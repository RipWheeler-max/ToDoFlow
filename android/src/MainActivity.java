package local.todoflow.next;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.Toast;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Collections;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import android.util.Base64;
import org.json.JSONObject;

// The bundled document is local. Only explicit, fixed destinations open externally.
public final class MainActivity extends Activity {
    private static final int OPEN=10, SAVE=11;
    private static final String PAGE="https://appassets.androidplatform.net/index.html?preview=android";
    private static final String SESSION_PREFS="todoflow_session";
    private static final String SESSION_KEY_ALIAS="todoflow_session_key_v1";
    private static final String PREF_IV="iv", PREF_CT="ct";
    private final Object sessionLock=new Object();
    private WebView view;
    private int safeLeft, safeTop, safeRight, safeBottom;
    private volatile String profile="",deviceKey="";
    private ValueCallback<Uri[]> fileResult;
    private byte[] pending;
    private final ExecutorService feeds=Executors.newFixedThreadPool(2);
    private final ExecutorService requests=Executors.newSingleThreadExecutor();

    private SecretKey sessionSecretKey() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if(ks.containsAlias(SESSION_KEY_ALIAS)){
            KeyStore.Entry entry=ks.getEntry(SESSION_KEY_ALIAS,null);
            if(entry instanceof KeyStore.SecretKeyEntry){
                return ((KeyStore.SecretKeyEntry)entry).getSecretKey();
            }
        }
        KeyGenerator kg=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(SESSION_KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return kg.generateKey();
    }

    private void loadSession(){
        synchronized(sessionLock){
            SharedPreferences prefs=getSharedPreferences(SESSION_PREFS,Context.MODE_PRIVATE);
            String ivB64=prefs.getString(PREF_IV,"");
            String ctB64=prefs.getString(PREF_CT,"");
            if(ivB64.isEmpty()||ctB64.isEmpty()){
                deviceKey="";profile="";
                return;
            }
            try{
                byte[] iv=Base64.decode(ivB64,Base64.NO_WRAP);
                byte[] ct=Base64.decode(ctB64,Base64.NO_WRAP);
                Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE,sessionSecretKey(),new GCMParameterSpec(128,iv));
                String json=new String(cipher.doFinal(ct),StandardCharsets.UTF_8);
                JSONObject obj=new JSONObject(json);
                String key=obj.optString("key","");
                String savedProfile=obj.optString("profile","");
                if(CloudTransport.validKey(key)){
                    deviceKey=key;
                    profile=savedProfile.length()<=3000?savedProfile:"";
                }else{
                    deviceKey="";profile="";
                    prefs.edit().clear().commit();
                }
            }catch(Exception ignored){
                deviceKey="";profile="";
                prefs.edit().clear().commit();
            }
        }
    }

    private void persistSession(String key,String savedProfile){
        synchronized(sessionLock){
            SharedPreferences prefs=getSharedPreferences(SESSION_PREFS,Context.MODE_PRIVATE);
            if(key.isEmpty()){
                prefs.edit().clear().commit();
                return;
            }
            try{
                String payload=new JSONObject()
                        .put("key",key)
                        .put("profile",savedProfile==null?"":savedProfile)
                        .toString();
                Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE,sessionSecretKey());
                byte[] ct=cipher.doFinal(payload.getBytes(StandardCharsets.UTF_8));
                byte[] iv=cipher.getIV();
                prefs.edit()
                        .putString(PREF_IV,Base64.encodeToString(iv,Base64.NO_WRAP))
                        .putString(PREF_CT,Base64.encodeToString(ct,Base64.NO_WRAP))
                        .commit();
            }catch(Exception ignored){
                runOnUiThread(()->notice("登录状态暂未能持久化保存，请重试"));
            }
        }
    }

    private void publishInsets(){
        if(isFinishing()||isDestroyed()||!PAGE.equals(view.getUrl()))return;
        String js="(()=>{const s=document.documentElement.style;["+
            safeLeft+","+safeTop+","+safeRight+","+safeBottom+
            "].forEach((px,i)=>s.setProperty('--tf-'+['left','top','right','bottom'][i],Math.ceil(px/window.devicePixelRatio)+'px'))})()";
        view.evaluateJavascript(js,null);
    }

    private void applyAppearance(boolean dark,int theme){
        if(isFinishing()||isDestroyed())return;
        if(android.os.Build.VERSION.SDK_INT>=30){
            android.view.WindowInsetsController controller=getWindow().getInsetsController();
            int flags=android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|
                    android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if(controller!=null)controller.setSystemBarsAppearance(dark?0:flags,flags);
        }else{
            int[] palette={0xffe4edfe,0xffd8efed,0xffffe4de,0xffeae4ff,0xffedf0f5};
            int tone=dark?0xff172137:palette[theme>=0&&theme<palette.length?theme:0];
            getWindow().setStatusBarColor(tone);
            getWindow().setNavigationBarColor(tone);
            getWindow().getDecorView().setSystemUiVisibility(dark?0:
                View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
    }

    @Override protected void onResume(){
        super.onResume();
        if(view!=null)view.post(()->{
            if(!isFinishing()&&!isDestroyed()&&PAGE.equals(view.getUrl()))
                view.evaluateJavascript("window.dispatchEvent(new Event('todoflow-resume'))",null);
        });
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        loadSession();
        view=new WebView(this);
        view.setBackgroundColor(Color.rgb(230,242,255));
        FrameLayout root=new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(230,242,255));
        root.addView(view,new FrameLayout.LayoutParams(-1,-1));
        view.setHorizontalScrollBarEnabled(false);
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        if(android.os.Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().setStatusBarColor(Color.TRANSPARENT);
            getWindow().setNavigationBarColor(Color.TRANSPARENT);
            getWindow().setStatusBarContrastEnforced(false);
            getWindow().setNavigationBarContrastEnforced(false);
            root.setOnApplyWindowInsetsListener((v,insets)->{
                android.graphics.Insets bar=insets.getInsets(WindowInsets.Type.systemBars()|
                        WindowInsets.Type.displayCutout());
                // Keep wallpaper edge to edge. Only the keyboard shrinks the real
                // viewport, so fixed inputs and native touches stay aligned.
                int ime=insets.getInsets(WindowInsets.Type.ime()).bottom;
                safeLeft=bar.left;safeRight=bar.right;safeTop=bar.top;
                safeBottom=Math.max(0,bar.bottom-ime);
                v.setPadding(0,0,0,ime);
                publishInsets();
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        applyAppearance(false,0);
        root.requestApplyInsets();
        WebSettings s=view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        view.setWebViewClient(new WebViewClient(){
            @Override public void onPageFinished(WebView web,String url){
                if(PAGE.equals(url))publishInsets();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView web,WebResourceRequest r){
                return !PAGE.equals(r.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView web,WebResourceRequest r){
                if(r.isForMainFrame() && PAGE.equals(r.getUrl().toString())){
                    try{
                        WebResourceResponse response=new WebResourceResponse("text/html","utf-8",getAssets().open("index.html"));
                        response.setResponseHeaders(Collections.singletonMap("Cache-Control","no-store"));
                        return response;
                    }catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","utf-8",404,"Not Found",null,new ByteArrayInputStream(new byte[0]));
            }
        });
        view.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView web,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(fileResult!=null)fileResult.onReceiveValue(null);
                fileResult=cb;
                boolean wantImage=String.join(",",params.getAcceptTypes()).contains("image");
                if(wantImage){
                    Intent pick=new Intent(Intent.ACTION_PICK).setDataAndType(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI,"image/*");
                    Intent get=Intent.createChooser(new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE),"选择相册图片");
                    Intent openDoc=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
                    Intent[] candidates=android.os.Build.VERSION.SDK_INT>=33?new Intent[]{
                        new Intent(android.provider.MediaStore.ACTION_PICK_IMAGES).setType("image/*"),
                        pick,get,openDoc
                    }:new Intent[]{pick,get,openDoc};
                    for(Intent intent:candidates){
                        try{startActivityForResult(intent,OPEN);return true;}
                        catch(android.content.ActivityNotFoundException|SecurityException ignored){}
                    }
                    fileResult.onReceiveValue(null);fileResult=null;notice("无法打开相册或文件选择器");
                    return true;
                }
                try{
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),OPEN);
                }catch(Exception e){
                    fileResult.onReceiveValue(null);fileResult=null;notice("无法打开系统文件选择器");
                }
                return true;
            }
        });
        view.addJavascriptInterface(new BackupWriter(),"ToDoFlowAndroid");
        view.loadUrl(PAGE);
    }

    private final class BackupWriter {
        @JavascriptInterface public void appearance(boolean dark,int theme){
            runOnUiThread(()->applyAppearance(dark,theme));
        }
        @JavascriptInterface public void setProfile(String key,String json){
            synchronized(sessionLock){
                if(CloudTransport.validKey(key)&&deviceKey.equals(key)&&json!=null&&json.length()<=3000){
                    profile=json;
                    persistSession(deviceKey,profile);
                }
            }
        }
        @JavascriptInterface public String currentProfile(){
            synchronized(sessionLock){return deviceKey.isEmpty()?"":profile;}
        }
        @JavascriptInterface public void avatar(String id){
            if(id==null||!id.matches("[a-f0-9-]{36}")||feeds.isShutdown())return;
            final String account=currentProfile();
            feeds.execute(()->{
                try{
                    String url=new JSONObject(account).getString("photo");
                    String src=CloudTransport.avatar(url);
                    if(!account.equals(currentProfile()))throw new IOException();
                    byte[] data=new JSONObject().put("src",src).toString().getBytes(StandardCharsets.UTF_8);
                    deliver(id,new CloudTransport.Reply(200,data));
                }catch(Exception ignored){deliver(id,new CloudTransport.Reply(404,new byte[0]));}
            });
        }
        @JavascriptInterface public void openCloud(){launch(CloudTransport.SITE);}
        @JavascriptInterface public void openRelease(boolean github){launch(github?CloudTransport.REPO:CloudTransport.HOME+"#downloads");}
        private void launch(String url){
            runOnUiThread(()->{
                try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));}
                catch(Exception e){notice("无法打开系统浏览器");}
            });
        }
        // Persisted in encrypted app-private SharedPreferences across restarts and OS process kills.
        @JavascriptInterface public String currentKey(){
            synchronized(sessionLock){return deviceKey;}
        }
        @JavascriptInterface public void useKey(String key){
            synchronized(sessionLock){
                if("".equals(key)||CloudTransport.validKey(key)){
                    if(!deviceKey.equals(key)||key.isEmpty())profile="";
                    deviceKey=key;
                    persistSession(deviceKey,profile);
                }
            }
        }
        @JavascriptInterface public void sync(String id,String key,String body,long revision){
            if(id==null||!id.matches("[a-f0-9-]{36}")||!CloudTransport.validKey(key)||requests.isShutdown())return;
            requests.execute(()->{
                CloudTransport.Reply result;
                try{result=CloudTransport.sync(key,body,revision);}
                catch(Exception ignored){result=new CloudTransport.Reply(0,new byte[0]);}
                deliver(id,result);
            });
        }
        @JavascriptInterface public void service(String id,String action,String json){
            if(id==null||!id.matches("[a-f0-9-]{36}")||action==null||requests.isShutdown())return;
            boolean update="github".equals(action)||"site".equals(action);
            String token="logout".equals(action)?deviceKey:"";
            (update?feeds:requests).execute(()->{
                try{deliver(id,CloudTransport.service(action,json,token));}
                catch(Exception ignored){deliver(id,new CloudTransport.Reply(0,new byte[0]));}
            });
        }
        private void deliver(String id,CloudTransport.Reply result){
            // Data from the network must never become executable script.
            String encoded=Base64.encodeToString(result.data,Base64.NO_WRAP);
            String call="window.toDoFlowReply?.('"+id+"',"+result.status+",'"+encoded+"')";
            runOnUiThread(()->{if(!isFinishing()&&!isDestroyed()&&PAGE.equals(view.getUrl()))view.evaluateJavascript(call,null);});
        }
        @JavascriptInterface public void save(String json){
            if(json==null || json.length()>64*1024*1024 || !json.startsWith("{"))return;
            runOnUiThread(()->{
                if(pending!=null || isFinishing())return;
                pending=json.getBytes(StandardCharsets.UTF_8);
                try{startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                        .putExtra(Intent.EXTRA_TITLE,"ToDoFlow-Next.json"),SAVE);}
                catch(Exception e){pending=null;notice("无法打开保存窗口");}
            });
        }
    }

    private void notice(String text){Toast.makeText(this,text,Toast.LENGTH_SHORT).show();}
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        Uri target=result==RESULT_OK && data!=null?data.getData():null;
        if(target!=null && !"content".equals(target.getScheme()))target=null;
        if(code==OPEN && fileResult!=null){
            fileResult.onReceiveValue(target==null?null:new Uri[]{target});fileResult=null;
        }else if(code==SAVE){
            final byte[] bytes=pending;
            final Uri file=target;
            pending=null;
            if(file==null || bytes==null)return;
            new Thread(()->{
                try{
                    try(OutputStream out=getContentResolver().openOutputStream(file,"wt")){
                        if(out==null)throw new IOException();
                        out.write(bytes);
                    }
                    runOnUiThread(()->notice("备份已保存"));
                }catch(Exception e){runOnUiThread(()->notice("备份未保存，请重试"));}
            }).start();
        }
    }

    @Override public void onBackPressed(){
        view.evaluateJavascript("!window.dispatchEvent(new Event('todoflow-back',{cancelable:true}))",
                handled->{if(!"true".equals(handled))moveTaskToBack(true);});
    }
    @Override protected void onDestroy(){
        if(fileResult!=null)fileResult.onReceiveValue(null);
        deviceKey=profile="";requests.shutdownNow();feeds.shutdownNow();
        view.removeJavascriptInterface("ToDoFlowAndroid");view.destroy();super.onDestroy();
    }
}
