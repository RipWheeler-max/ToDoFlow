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
        System.out.println("Android transport OK");
    }
}
