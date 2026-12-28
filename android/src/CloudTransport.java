package local.todoflow.next;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

// App-level transport only. The bundled WebView does not load any remote documents.
final class CloudTransport {
    static final String SITE="https://todoflow-cloud.roguesky029.workers.dev/";
    static final String HOME="https://todoflow-next.teal-quail-5634.chatgpt.site/";
    static final String REPO="https://github.com/RipWheeler-max/ToDoFlow/releases";
    static final String RELEASES="https://api.github.com/repos/RipWheeler-max/ToDoFlow/releases?per_page=10";
    static boolean validKey(String s){return s!=null&&s.matches("tfd_[a-f0-9]{64}");}
    static final class Reply {
        final int status;
        final byte[] data;
        Reply(int status,byte[] data){this.status=status;this.data=data;}
    }
    static Reply service(String action,String json,String key) throws IOException {
        String target;
        switch(action){
            case "site":target=HOME+"release.json";break;
            case "github":target=RELEASES;break;
            case "android-redeem":case "usage":case "login":case "register":case "logout":target=SITE+"v1/auth/"+action;break;
            default:throw new IOException();
        }
        HttpsURLConnection c=(HttpsURLConnection)new URL(target).openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setUseCaches(false);
            // Registration can take longer than a public release check on a cold connection.
            c.setConnectTimeout(target.startsWith(SITE)?8000:5500);
            c.setReadTimeout(target.startsWith(SITE)?15000:7000);
            c.setRequestProperty("User-Agent","ToDoFlow-App");
            c.setRequestProperty("Accept","application/json");
            if(target.startsWith(SITE)){
                if(json==null||json.length()>2048)throw new IOException();
                if("logout".equals(action)){
                    if(!validKey(key))throw new IOException();
                    c.setRequestProperty("Authorization","Bearer "+key);
                }
                c.setRequestMethod("POST");c.setDoOutput(true);
                c.setRequestProperty("Content-Type","application/json");
                byte[] bytes=json.getBytes(StandardCharsets.UTF_8);
                c.setFixedLengthStreamingMode(bytes.length);
                try(OutputStream out=c.getOutputStream()){out.write(bytes);}
            }
            return read(c,524288);
        }finally{c.disconnect();}
    }
    // Independent of cloud transport. No bearer token, redirects, or WebView access.
    static boolean validPhoto(String url){
        return url!=null&&url.length()<=1024&&url.matches("https://lh[1-6]\\.googleusercontent\\.com/[a-zA-Z0-9_./=+-]+");
    }
    static String avatar(String url)throws IOException {
        if(!validPhoto(url))throw new IOException();
        return readAvatar((HttpsURLConnection)new URL(url).openConnection());
    }
    static String readAvatar(HttpsURLConnection c)throws IOException {
        if(!validPhoto(c.getURL().toString()))throw new IOException();
        try{
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(4500);
            c.setReadTimeout(4500);
            c.setRequestProperty("Accept","image/jpeg,image/png,image/webp");
            Reply r=read(c,131072);
            String type=c.getContentType();
            if(r.status!=200||r.data.length==0||type==null||!type.matches("image/(jpeg|png|webp)"))throw new IOException();
            return "data:"+type+";base64,"+java.util.Base64.getEncoder().encodeToString(r.data);
        }finally{c.disconnect();}
    }
    static Reply sync(String key,String data,long revision) throws IOException {
        return request((HttpsURLConnection)new URL(SITE+"v1/sync").openConnection(),key,data,revision);
    }
    static Reply request(HttpsURLConnection c,String key,String data,long revision) throws IOException {
        if(!validKey(key)||!c.getURL().toString().equals(SITE+"v1/sync"))throw new IOException();
        try {
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(10000);
            c.setReadTimeout(12000);
            c.setRequestProperty("Content-Type","application/json");
            c.setRequestProperty("Authorization","Bearer "+key);
            if(data!=null){
                byte[] bytes=data.getBytes(StandardCharsets.UTF_8);
                if(bytes.length>1048576)throw new IOException();
                c.setRequestMethod("PUT");
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(bytes.length);
                try(OutputStream out=c.getOutputStream()){out.write(bytes);}
            }else if(revision>=0)c.setRequestProperty("X-ToDoFlow-Revision",Long.toString(revision));
            return read(c,1100000);
        }finally{c.disconnect();}
    }
    private static Reply read(HttpsURLConnection c,int maxBytes)throws IOException {
            int status=c.getResponseCode();
            if(status!=200)return new Reply(status,new byte[0]);
            try(InputStream in=c.getInputStream();ByteArrayOutputStream result=new ByteArrayOutputStream()){
                byte[] block=new byte[8192];int n;
                while((n=in.read(block))!=-1){
                    if(result.size()+n>maxBytes)throw new IOException();
                    result.write(block,0,n);
                }
                return new Reply(status,result.toByteArray());
            }
    }
}
