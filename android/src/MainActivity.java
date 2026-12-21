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
    private ValueCallback<Uri[]> fileResult;
    private byte[] pending;
    private final ExecutorService feeds=Executors.newFixedThreadPool(2);
    private volatile String deviceKey="";
    private final ExecutorService requests=Executors.newSingleThreadExecutor();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        view=new WebView(this);
        view.setBackgroundColor(Color.rgb(230,242,255));
        getWindow().setStatusBarColor(Color.rgb(230,242,255));
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        // Insets must reduce the WebView's actual viewport. WebView padding alone
        // can leave CSS fixed controls and the native touch surface out of sync.
        FrameLayout root=new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(230,242,255));
        root.addView(view,new FrameLayout.LayoutParams(-1,-1));
        view.setHorizontalScrollBarEnabled(false);
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        if(android.os.Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v,insets)->{
                android.graphics.Insets bar=insets.getInsets(WindowInsets.Type.systemBars()|
                        WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                v.setPadding(bar.left,bar.top,bar.right,bar.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        root.requestApplyInsets();
        WebSettings s=view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        view.setWebViewClient(new WebViewClient(){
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
        @JavascriptInterface public void pair(String challenge){
            if(challenge!=null&&challenge.matches("[0-9a-f]{64}"))launch(CloudTransport.SITE+"#pair="+challenge);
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
            if("".equals(key)||CloudTransport.validKey(key))deviceKey=key;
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
        deviceKey="";requests.shutdownNow();feeds.shutdownNow();
        view.removeJavascriptInterface("ToDoFlowAndroid");view.destroy();super.onDestroy();
    }
}
