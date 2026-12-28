package local.todoflow.next;
import java.io.*;
import java.net.URL;
import java.security.cert.Certificate;
import javax.net.ssl.HttpsURLConnection;

public final class CloudTransportTest {
    static class Fake extends HttpsURLConnection {
        ByteArrayOutputStream body=new ByteArrayOutputStream();
        byte[] response=new byte[0];
        int status=200;
        String type="image/png";
        public String getContentType(){return type;}
        Fake(String address)throws Exception{super(new URL(address));}
        public int getResponseCode(){return status;}
        public InputStream getInputStream(){return new ByteArrayInputStream(response);}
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
        String photo="https://lh3.googleusercontent.com/a/fixture=s96-c";
        Fake image=new Fake(photo);image.response=new byte[]{1,2,3};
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
        assert CloudTransport.validWebClientId("57466226327-abc123def.apps.googleusercontent.com");
        assert !CloudTransport.validWebClientId("");
        assert !CloudTransport.validWebClientId("not-a-client-id.example.com");
        assert CloudTransport.validAuthDomain("todoflow-95f29.firebaseapp.com");
        assert !CloudTransport.validAuthDomain("evil.example.com");
        Fake idp=new Fake("https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=testkey");
        idp.response="{\"idToken\":\"fb.jwt.tok\"}".getBytes("UTF-8");
        assert CloudTransport.exchangeGoogleTokenJson(idp,"todoflow-95f29.firebaseapp.com","g.jwt.tok").contains("fb.jwt.tok");
        assert idp.getRequestMethod().equals("POST");
        assert !idp.getInstanceFollowRedirects()&&!idp.getUseCaches();
        String idpSent=idp.body.toString("UTF-8");
        assert idpSent.contains("id_token=g.jwt.tok&providerId=google.com");
        assert idpSent.contains("https://todoflow-95f29.firebaseapp.com/__/auth/handler");
        try{CloudTransport.exchangeGoogleTokenJson(new Fake("https://example.invalid/?key=x"),"todoflow-95f29.firebaseapp.com","tok");throw new AssertionError();}catch(IOException expected){}
        String ticketHex=String.join("",java.util.Collections.nCopies(64,"a"));
        Fake login=new Fake(CloudTransport.SITE+"v1/auth/android-login");
        login.response=("{\"ticket\":\""+ticketHex+"\"}").getBytes("UTF-8");
        assert CloudTransport.createAndroidTicketJson(login,"{\"token\":\"fb.jwt.tok\",\"challenge\":\""+ticketHex+"\"}").contains(ticketHex);
        assert !login.getInstanceFollowRedirects()&&!login.getUseCaches();
        try{CloudTransport.createAndroidTicketJson(new Fake("https://example.invalid/v1/auth/android-login"),"{}");throw new AssertionError();}catch(IOException expected){}
        System.out.println("Android transport, avatar and native login OK");
    }
}
