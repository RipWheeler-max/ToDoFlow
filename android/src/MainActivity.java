package local.todoflow.next;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.Toast;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import android.util.Base64;

// The bundled document is local. Only explicit, fixed destinations open externally.
public final class MainActivity extends Activity {
    private static final int OPEN=10, SAVE=11;
    private static final String PAGE="https://appassets.androidplatform.net/index.html?preview=android";
    private WebView view;
    private int safeLeft, safeTop, safeRight, safeBottom;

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

    private volatile String loginTicket="",profile="";
    private volatile boolean awaitingLogin;
    private volatile String firebaseApiKey="",firebaseAuthDomain="",googleWebClientId=CloudTransport.GOOGLE_WEB_CLIENT_ID;
    private android.os.CancellationSignal googleCancel;
    private void loadCloudConfig(){
        if(feeds.isShutdown())return;
        feeds.execute(()->{
            try{
                org.json.JSONObject cfg=new org.json.JSONObject(CloudTransport.cloudConfigJson());
                org.json.JSONObject fb=cfg.optJSONObject("firebase");
                if(fb!=null){
                    firebaseApiKey=fb.optString("apiKey","");
                    firebaseAuthDomain=fb.optString("authDomain","");
                }
                if(!CloudTransport.validWebClientId(googleWebClientId)){
                    String remoteClient=cfg.optString("googleWebClientId","");
                    if(CloudTransport.validWebClientId(remoteClient))googleWebClientId=remoteClient;
                }
            }catch(Exception ignored){}
        });
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        if(!awaitingLogin || !Intent.ACTION_VIEW.equals(intent.getAction()))return;
        Uri uri=intent.getData();
        if(uri==null || !uri.buildUpon().fragment(null).build().toString().equals(CloudTransport.SITE+"android/return"))return;
        String ticket=uri.getEncodedFragment();
        if(ticket==null)ticket=intent.getStringExtra("ticket");
        if(ticket!=null && ticket.matches("[a-f0-9]{64}"))loginTicket=ticket;
    }

    @Override protected void onResume(){
        super.onResume();
        if(view!=null)view.post(()->{
            if(!isFinishing()&&!isDestroyed()&&PAGE.equals(view.getUrl()))
                view.evaluateJavascript("window.dispatchEvent(new Event('todoflow-resume'))",null);
        });
    }
    private ValueCallback<Uri[]> fileResult;
    private byte[] pending;
    private final ExecutorService feeds=Executors.newFixedThreadPool(2);
    private volatile String deviceKey="";
    private final ExecutorService requests=Executors.newSingleThreadExecutor();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if(Intent.ACTION_VIEW.equals(getIntent().getAction())){
            // A cold start no longer has the in-memory verifier. Never accept
            // the incoming link as authority to open a different account.
            setIntent(new Intent(this,MainActivity.class));
            notice("登录已中断，请在设置中重新登录");
        }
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
                String kind=String.join(",",params.getAcceptTypes()).contains("image")?"image/*":"*/*";
                try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType(kind),OPEN);}
                catch(Exception e){fileResult.onReceiveValue(null);fileResult=null;notice("无法打开系统文件选择器");}
                return true;
            }
        });
        view.addJavascriptInterface(new BackupWriter(),"ToDoFlowAndroid");
        view.loadUrl(PAGE);
        loadCloudConfig();
    }

    private final class BackupWriter {
        @JavascriptInterface public void appearance(boolean dark,int theme){
            runOnUiThread(()->applyAppearance(dark,theme));
        }
        @JavascriptInterface public boolean nativeGoogleReady(){
            return android.os.Build.VERSION.SDK_INT>=34 && CloudTransport.validWebClientId(googleWebClientId);
        }
        @JavascriptInterface public void googleLogin(String id,String challenge){
            if(id==null||!id.matches("[a-f0-9-]{36}")||challenge==null||!challenge.matches("[0-9a-f]{64}"))return;
            if(!nativeGoogleReady()){
                deliver(id,new CloudTransport.Reply(501,new byte[0]));
                return;
            }
            loginTicket="";
            awaitingLogin=true;
            final String clientId=googleWebClientId;
            runOnUiThread(()->{
                if(isFinishing()||isDestroyed()){
                    deliver(id,new CloudTransport.Reply(499,new byte[0]));
                    return;
                }
                if(googleCancel!=null)try{googleCancel.cancel();}catch(Exception ignored){}
                googleCancel=NativeGoogleLogin.signIn(MainActivity.this,clientId,new NativeGoogleLogin.Callback(){
                    @Override public void onToken(String googleIdToken){
                        googleCancel=null;
                        if(requests.isShutdown()){
                            deliver(id,new CloudTransport.Reply(502,new byte[0]));
                            return;
                        }
                        requests.execute(()->{
                            try{
                                if(firebaseApiKey.isEmpty()||!CloudTransport.validAuthDomain(firebaseAuthDomain)){
                                    org.json.JSONObject fb=new org.json.JSONObject(CloudTransport.cloudConfigJson()).getJSONObject("firebase");
                                    firebaseApiKey=fb.getString("apiKey");
                                    firebaseAuthDomain=fb.getString("authDomain");
                                }
                                String idpBody=CloudTransport.exchangeGoogleTokenJson(firebaseApiKey,firebaseAuthDomain,googleIdToken);
                                String firebaseToken=new org.json.JSONObject(idpBody).optString("idToken","");
                                if(firebaseToken.isEmpty()||firebaseToken.length()>6800)throw new IOException();
                                String ticketBody=CloudTransport.createAndroidTicketJson(firebaseToken,challenge);
                                String ticket=new org.json.JSONObject(ticketBody).optString("ticket","");
                                if(!ticket.matches("[a-f0-9]{64}")||!awaitingLogin)throw new IOException();
                                loginTicket=ticket;
                                byte[] data=new org.json.JSONObject().put("ok",true).toString().getBytes(StandardCharsets.UTF_8);
                                deliver(id,new CloudTransport.Reply(200,data));
                            }catch(Exception ignored){
                                deliver(id,new CloudTransport.Reply(502,new byte[0]));
                            }
                        });
                    }
                    @Override public void onCanceled(){
                        googleCancel=null;
                        deliver(id,new CloudTransport.Reply(499,new byte[0]));
                    }
                    @Override public void onUnavailable(){
                        googleCancel=null;
                        deliver(id,new CloudTransport.Reply(501,new byte[0]));
                    }
                });
            });
        }
        @JavascriptInterface public void pair(String challenge){
            if(challenge==null||!challenge.matches("[0-9a-f]{64}"))return;
            loginTicket="";
            awaitingLogin=true;
            launch(CloudTransport.SITE+"android/login#android="+challenge);
        }
        @JavascriptInterface public String loginTicket(){return loginTicket;}
        @JavascriptInterface public void endLogin(){
            awaitingLogin=false;
            loginTicket="";
            if(googleCancel!=null)try{googleCancel.cancel();googleCancel=null;}catch(Exception ignored){}
        }
        @JavascriptInterface public void setProfile(String key,String json){
            if(CloudTransport.validKey(key)&&deviceKey.equals(key)&&json!=null&&json.length()<=3000)profile=json;
        }
        @JavascriptInterface public String currentProfile(){return deviceKey.isEmpty()?"":profile;}
        @JavascriptInterface public void avatar(String id){
            if(id==null||!id.matches("[a-f0-9-]{36}")||feeds.isShutdown())return;
            final String account=currentProfile();
            feeds.execute(()->{
                try{
                    String url=new org.json.JSONObject(account).getString("photo");
                    String src=CloudTransport.avatar(url);
                    if(!account.equals(currentProfile()))throw new IOException();
                    byte[] data=new org.json.JSONObject().put("src",src).toString().getBytes(StandardCharsets.UTF_8);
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
        // Only retained in this Activity, including across document reloads.
        @JavascriptInterface public String currentKey(){return deviceKey;}
        @JavascriptInterface public void useKey(String key){
            if("".equals(key)||CloudTransport.validKey(key)){
                endLogin();
                if(!deviceKey.equals(key)||key.isEmpty())profile="";
                deviceKey=key;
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
        if(googleCancel!=null)try{googleCancel.cancel();googleCancel=null;}catch(Exception ignored){}
        deviceKey=profile=loginTicket=firebaseApiKey=firebaseAuthDomain="";awaitingLogin=false;requests.shutdownNow();feeds.shutdownNow();
        view.removeJavascriptInterface("ToDoFlowAndroid");view.destroy();super.onDestroy();
    }
}
