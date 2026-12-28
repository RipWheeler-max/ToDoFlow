package local.todoflow.next;
import java.io.*;
import java.net.URL;
import java.security.cert.Certificate;
import javax.net.ssl.HttpsURLConnection;

public final class CloudTransportTest {
    static class Fake extends HttpsURLConnection {
        ByteArrayOutputStream body=new ByteArrayOutputStream();
        byte[] response=new byte[0];
        byte[] errorResponse=new byte[0];
        int status=200;
        String type="application/json";
        public String getContentType(){return type;}
        Fake(String address)throws Exception{super(new URL(address));}
        public int getResponseCode(){return status;}
        public InputStream getInputStream(){return new ByteArrayInputStream(response);}
        public InputStream getErrorStream(){return errorResponse.length==0?null:new ByteArrayInputStream(errorResponse);}
        public OutputStream getOutputStream(){return body;}
        public boolean usingProxy(){return false;}
        public void connect(){}
        public void disconnect(){}
        public String getCipherSuite(){return null;}
        public Certificate[] getLocalCertificates(){return null;}
        public Certificate[] getServerCertificates(){return null;}
    }
    public static void main(String[] args)throws Exception {
        String endpoint=CloudTransport.SITE+"v1/sync";
        String key="tfd_"+String.join("",java.util.Collections.nCopies(64,"f"));
        Fake c=new Fake(endpoint);
        assert CloudTransport.request(c,key,null,7).status==200;
        assert c.getRequestMethod().equals("GET");
        assert c.getRequestProperty("X-ToDoFlow-Revision").equals("7");
        assert c.getRequestProperty("Authorization").equals("Bearer "+key);
        assert !c.getInstanceFollowRedirects()&&!c.getUseCaches();
        String body="{\"title\":\"需要同步\"}";
        c=new Fake(endpoint);
        CloudTransport.request(c,key,body,-1);
        assert c.getRequestMethod().equals("PUT");
        assert c.body.toString("UTF-8").equals(body);
        for(int status:new int[]{302,401,409,422,503}){
            c=new Fake(endpoint);c.status=status;
            assert CloudTransport.request(c,key,null,-1).status==status;
        }
        c=new Fake(endpoint);c.response=new byte[1100001];
        try{CloudTransport.request(c,key,null,0);throw new AssertionError();}catch(IOException expected){}
        try{CloudTransport.request(new Fake("https://example.invalid/"),key,null,0);throw new AssertionError();}catch(IOException expected){}
        try{CloudTransport.request(new Fake(endpoint),"malformed",null,0);throw new AssertionError();}catch(IOException expected){}

        // 统一邮箱认证接口：GET config、POST email-send/register/login/email-login/email-reset 及错误响应体透传
        Fake cfg=new Fake(CloudTransport.SITE+"v1/auth/config");
        cfg.response="{\"emailAuth\":true,\"mailCode\":true}".getBytes("UTF-8");
        CloudTransport.Reply cfgReply=CloudTransport.serviceRequest(cfg,"config",null,"",true);
        assert cfgReply.status==200&&new String(cfgReply.data,"UTF-8").contains("mailCode");
        assert cfg.getRequestMethod().equals("GET");
        assert !cfg.getInstanceFollowRedirects()&&!cfg.getUseCaches();

        Fake sendOtp=new Fake(CloudTransport.SITE+"v1/auth/email-send");
        sendOtp.status=409;
        sendOtp.errorResponse="{\"error\":\"email_exists\"}".getBytes("UTF-8");
        CloudTransport.Reply errReply=CloudTransport.serviceRequest(sendOtp,"email-send","{\"email\":\"a@b.co\",\"purpose\":\"register\",\"client\":\"Android\"}","",false);
        assert errReply.status==409&&new String(errReply.data,"UTF-8").contains("email_exists");
        assert sendOtp.getRequestMethod().equals("POST");

        try{CloudTransport.serviceRequest(new Fake("https://example.invalid/v1/auth/login"),"login","{}","",false);throw new AssertionError();}catch(IOException expected){}

        String photo="https://lh3.googleusercontent.com/a/fixture=s96-c";
        Fake image=new Fake(photo);image.type="image/png";image.response=new byte[]{1,2,3};
        assert CloudTransport.readAvatar(image).equals("data:image/png;base64,AQID");
        assert image.getRequestProperty("Authorization")==null;
        assert !image.getInstanceFollowRedirects()&&!image.getUseCaches();
        for(String src:new String[]{"https://evil.example/a","http://lh3.googleusercontent.com/a",
                "https://lh3.googleusercontent.com.evil.example/a","https://lh3.googleusercontent.com@evil.example/a"}){
            assert !CloudTransport.validPhoto(src);
        }
        image.type="image/svg+xml";
        try{CloudTransport.readAvatar(image);throw new AssertionError();}catch(IOException expected){}
        image.type="image/jpeg";image.response=new byte[131073];
        try{CloudTransport.readAvatar(image);throw new AssertionError();}catch(IOException expected){}
        image.status=302;image.response=new byte[]{1};
        try{CloudTransport.readAvatar(image);throw new AssertionError();}catch(IOException expected){}
        System.out.println("Android transport, unified email auth and avatar OK");
    }
}
