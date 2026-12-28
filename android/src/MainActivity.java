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
import org.json.JSONArray;
import org.json.JSONObject;

// The bundled document is local. Only explicit, fixed destinations open externally.
public final class MainActivity extends Activity {
    private static final int OPEN=10, SAVE=11;
    private static final long PENDING_TTL_MS=300_000L;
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
    private volatile String firebaseApiKey="";
    // Pending unverified email tokens stay strictly in Activity memory (max 5 minutes) and never reach JS.
    private volatile String pendingIdToken="",pendingRefreshToken="";
    private volatile long pendingStartedMs;

    private void clearPendingEmail(){
        pendingIdToken="";
        pendingRefreshToken="";
        pendingStartedMs=0;
    }

    private String ensureApiKey() throws Exception {
        String key=firebaseApiKey;
        if(CloudTransport.validApiKey(key))return key;
        JSONObject cfg=new JSONObject(CloudTransport.cloudConfigJson());
        JSONObject fb=cfg.getJSONObject("firebase");
        key=fb.getString("apiKey");
        if(!CloudTransport.validApiKey(key))throw new IOException();
        firebaseApiKey=key;
        return key;
    }

    private static String firebaseError(CloudTransport.Reply r){
        try{
            String raw=new JSONObject(new String(r.data,StandardCharsets.UTF_8))
                    .getJSONObject("error").optString("message","");
            String code=raw.split("[: ]",2)[0];
            if("EMAIL_NOT_FOUND".equals(code)||"INVALID_LOGIN_CREDENTIALS".equals(code)||
               "INVALID_PASSWORD".equals(code)||"EMAIL_EXISTS".equals(code)||
               "INVALID_EMAIL".equals(code)||"USER_DISABLED".equals(code)||
               "TOO_MANY_ATTEMPTS_TRY_LATER".equals(code)||"WEAK_PASSWORD".equals(code)||
               "OPERATION_NOT_ALLOWED".equals(code))return code;
        }catch(Exception ignored){}
        return "UNKNOWN";
    }

    private static String mapError(String fbCode){
        switch(fbCode){
            case "INVALID_PASSWORD":
            case "EMAIL_EXISTS":return "wrong_password";
            case "INVALID_EMAIL":return "invalid_email";
            case "WEAK_PASSWORD":return "weak_password";
            case "USER_DISABLED":return "disabled";
            case "TOO_MANY_ATTEMPTS_TRY_LATER":return "rate_limited";
            case "OPERATION_NOT_ALLOWED":return "provider_disabled";
            default:return "failed";
        }
    }

    private static boolean lookupVerified(String apiKey,String idToken) throws Exception {
        String body="{\"idToken\":\""+CloudTransport.jsonEscape(idToken)+"\"}";
        CloudTransport.Reply r=CloudTransport.firebaseCall("lookup",apiKey,body,false);
        if(r.status!=200)throw new IOException();
        JSONArray users=new JSONObject(new String(r.data,StandardCharsets.UTF_8)).optJSONArray("users");
        if(users==null||users.length()!=1)throw new IOException();
        JSONObject user=users.getJSONObject(0);
        if(user.optBoolean("disabled",false))throw new IOException("disabled");
        return user.optBoolean("emailVerified",false);
    }

    private static boolean sendVerifyEmail(String apiKey,String idToken) {
        try{
            String body="{\"requestType\":\"VERIFY_EMAIL\",\"idToken\":\""+CloudTransport.jsonEscape(idToken)+"\"}";
            return CloudTransport.firebaseCall("sendOobCode",apiKey,body,true).status==200;
        }catch(Exception ignored){return false;}
    }

    private static CloudTransport.Reply jsonReply(JSONObject obj){
        return new CloudTransport.Reply(200,obj.toString().getBytes(StandardCharsets.UTF_8));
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
    }

    private final class BackupWriter {
        @JavascriptInterface public void appearance(boolean dark,int theme){
            runOnUiThread(()->applyAppearance(dark,theme));
        }
        @JavascriptInterface public void emailAuth(String id,String action,String json){
            if(id==null||!id.matches("[a-f0-9-]{36}")||action==null||json==null||json.length()>2048||requests.isShutdown())return;
            requests.execute(()->{
                try{
                    JSONObject input=new JSONObject(json);
                    if("login".equals(action)){
                        String email=input.optString("email","").trim().toLowerCase();
                        String password=input.optString("password","");
                        String challenge=input.optString("challenge","");
                        if(!CloudTransport.validEmail(email)){deliver(id,jsonReply(new JSONObject().put("state","error").put("code","invalid_email")));return;}
                        if(password.length()<6||password.length()>128){deliver(id,jsonReply(new JSONObject().put("state","error").put("code","weak_password")));return;}
                        if(!challenge.matches("[a-f0-9]{64}")){deliver(id,jsonReply(new JSONObject().put("state","error").put("code","failed")));return;}
                        clearPendingEmail();
                        loginTicket="";
                        awaitingLogin=true;
                        String apiKey=ensureApiKey();
                        String body="{\"email\":\""+CloudTransport.jsonEscape(email)+"\",\"password\":\""+
                                CloudTransport.jsonEscape(password)+"\",\"returnSecureToken\":true}";
                        CloudTransport.Reply res=CloudTransport.firebaseCall("signInWithPassword",apiKey,body,true);
                        boolean created=false;
                        if(res.status!=200){
                            String code=firebaseError(res);
                            if("EMAIL_NOT_FOUND".equals(code)||"INVALID_LOGIN_CREDENTIALS".equals(code)){
                                res=CloudTransport.firebaseCall("signUp",apiKey,body,true);
                                if(res.status!=200){
                                    deliver(id,jsonReply(new JSONObject().put("state","error").put("code",mapError(firebaseError(res)))));
                                    return;
                                }
                                created=true;
                            }else{
                                deliver(id,jsonReply(new JSONObject().put("state","error").put("code",mapError(code))));
                                return;
                            }
                        }
                        JSONObject auth=new JSONObject(new String(res.data,StandardCharsets.UTF_8));
                        String idToken=auth.optString("idToken","");
                        String refresh=auth.optString("refreshToken","");
                        if(idToken.isEmpty()||idToken.length()>6800)throw new IOException();
                        boolean verified=!created&&lookupVerified(apiKey,idToken);
                        if(!verified){
                            if(!awaitingLogin)return;
                            pendingIdToken=idToken;
                            pendingRefreshToken=refresh;
                            pendingStartedMs=System.currentTimeMillis();
                            boolean sent=created&&sendVerifyEmail(apiKey,idToken);
                            deliver(id,jsonReply(new JSONObject().put("state","verify").put("existing",!created).put("mailSent",sent)));
                            return;
                        }
                        String ticketBody=CloudTransport.createAndroidTicketJson(idToken,challenge);
                        String ticket=new JSONObject(ticketBody).optString("ticket","");
                        if(!ticket.matches("[a-f0-9]{64}")||!awaitingLogin)throw new IOException();
                        loginTicket=ticket;
                        deliver(id,jsonReply(new JSONObject().put("state","ok")));
                    }else if("check".equals(action)){
                        String challenge=input.optString("challenge","");
                        if(!challenge.matches("[a-f0-9]{64}")){deliver(id,jsonReply(new JSONObject().put("state","error").put("code","failed")));return;}
                        String refresh=pendingRefreshToken;
                        long started=pendingStartedMs;
                        if(refresh.isEmpty()||System.currentTimeMillis()-started>PENDING_TTL_MS){
                            clearPendingEmail();
                            deliver(id,jsonReply(new JSONObject().put("state","expired")));
                            return;
                        }
                        String apiKey=ensureApiKey();
                        CloudTransport.Reply tr=CloudTransport.refreshIdToken(apiKey,refresh);
                        if(tr.status!=200){deliver(id,jsonReply(new JSONObject().put("state","expired")));clearPendingEmail();return;}
                        JSONObject refreshed=new JSONObject(new String(tr.data,StandardCharsets.UTF_8));
                        String freshToken=refreshed.optString("id_token","");
                        String nextRefresh=refreshed.optString("refresh_token",refresh);
                        if(freshToken.isEmpty()||freshToken.length()>6800)throw new IOException();
                        pendingIdToken=freshToken;
                        pendingRefreshToken=nextRefresh;
                        if(!lookupVerified(apiKey,freshToken)){
                            deliver(id,jsonReply(new JSONObject().put("state","unverified")));
                            return;
                        }
                        String ticketBody=CloudTransport.createAndroidTicketJson(freshToken,challenge);
                        String ticket=new JSONObject(ticketBody).optString("ticket","");
                        if(!ticket.matches("[a-f0-9]{64}")||!awaitingLogin)throw new IOException();
                        clearPendingEmail();
                        loginTicket=ticket;
                        deliver(id,jsonReply(new JSONObject().put("state","ok")));
                    }else if("resend".equals(action)){
                        String token=pendingIdToken;
                        if(token.isEmpty()||System.currentTimeMillis()-pendingStartedMs>PENDING_TTL_MS){
                            clearPendingEmail();
                            deliver(id,jsonReply(new JSONObject().put("state","expired")));
                            return;
                        }
                        boolean sent=sendVerifyEmail(ensureApiKey(),token);
                        deliver(id,jsonReply(new JSONObject().put("state",sent?"sent":"error").put("code",sent?"":"rate_limited")));
                    }else if("reset".equals(action)){
                        String email=input.optString("email","").trim().toLowerCase();
                        if(!CloudTransport.validEmail(email)){deliver(id,jsonReply(new JSONObject().put("state","error").put("code","invalid_email")));return;}
                        String body="{\"requestType\":\"PASSWORD_RESET\",\"email\":\""+CloudTransport.jsonEscape(email)+"\"}";
                        CloudTransport.Reply res=CloudTransport.firebaseCall("sendOobCode",ensureApiKey(),body,true);
                        if(res.status==200)deliver(id,jsonReply(new JSONObject().put("state","sent")));
                        else deliver(id,jsonReply(new JSONObject().put("state","error").put("code",mapError(firebaseError(res)))));
                    }
                }catch(Exception e){
                    String code="disabled".equals(e.getMessage())?"disabled":"network";
                    try{deliver(id,jsonReply(new JSONObject().put("state","error").put("code",code)));}
                    catch(Exception ignored){deliver(id,new CloudTransport.Reply(502,new byte[0]));}
                }
            });
        }
        @JavascriptInterface public void pair(String challenge){
            if(challenge==null||!challenge.matches("[0-9a-f]{64}"))return;
            clearPendingEmail();
            loginTicket="";
            awaitingLogin=true;
            launch(CloudTransport.SITE+"android/login#android="+challenge);
        }
        @JavascriptInterface public String loginTicket(){return loginTicket;}
        @JavascriptInterface public void endLogin(){
            awaitingLogin=false;
            loginTicket="";
            clearPendingEmail();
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
        deviceKey=profile=loginTicket=firebaseApiKey="";clearPendingEmail();awaitingLogin=false;requests.shutdownNow();feeds.shutdownNow();
        view.removeJavascriptInterface("ToDoFlowAndroid");view.destroy();super.onDestroy();
    }
}
