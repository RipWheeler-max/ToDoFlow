use super::sync_request;
use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Write},
    process::{Command, Stdio},
    time::{SystemTime, UNIX_EPOCH},
};

#[test]
fn native_and_web_share_authenticated_workspace() {
    // Run the actual server in its own process, with no access to the application's store.
    let path = std::env::temp_dir().join(format!(
        "tf-transport-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let mut child=Command::new("node").args(["--input-type=module","-e",r#"
        import {host} from '../../sync/local/host.mjs'
        import {once} from 'node:events'
        import {readFileSync} from 'node:fs'
        import {join} from 'node:path'
        import {createInterface} from 'node:readline'
        const dir=process.argv[1]
        const server=host(dir,0,false)
        await once(server,'listening')
        const url='http://127.0.0.1:'+server.address().port+'/v1/sync'
        const key=readFileSync(join(dir,'device.key'),'utf8')
        console.log(JSON.stringify([url,key]))
        const headers={'content-type':'application/json',authorization:'Bearer '+key}
        const input=createInterface({input:process.stdin})
        for await (const line of input){
            if(line!=='peer')break
            const {revision,items}=await (await fetch(url,{headers})).json()
            items[0].done=true
            const saved=await fetch(url,{method:'PUT',headers,body:JSON.stringify({base:revision,op:crypto.randomUUID(),items})})
            console.log(JSON.stringify([items[0].title,saved.status,(await saved.json()).revision]))
        }
        server.close()
    "#]).arg(&path).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
    let mut reader = BufReader::new(child.stdout.take().unwrap()).lines();
    let (url, key): (String, String) =
        serde_json::from_str(&reader.next().unwrap().unwrap()).unwrap();
    tauri::async_runtime::block_on(async {
        let request = |body| sync_request(url.clone(), key.clone(), body, None);
        assert_eq!(
            sync_request(url.clone(), "X".repeat(43), None, None)
                .await
                .unwrap()["status"],
            401
        );
        assert_eq!(request(None).await.unwrap()["data"]["revision"], 0);
        let body=json!({"base":0,"op":"a0000000-0000-4000-8000-000000000001","items":[{
            "id":"b0000000-0000-4000-8000-000000000001","parent":null,"title":"联动测试","note":"",
            "done":false,"paused":false,"deadline":null,"color":0,"symbol":null,"character":null,"rank":0,"deleted":null
        }]}).to_string();
        for _ in 0..2 {
            let res = request(Some(body.clone())).await.unwrap();
            assert_eq!(res["status"], 200);
            assert_eq!(res["data"]["revision"], 1);
        }
        writeln!(child.stdin.as_mut().unwrap(), "peer").unwrap();
        let peer: Value = serde_json::from_str(&reader.next().unwrap().unwrap()).unwrap();
        assert_eq!(peer, json!(["联动测试", 200, 2]));
        assert_eq!(request(Some(body)).await.unwrap()["status"], 409);
        let snap = request(None).await.unwrap();
        assert_eq!(snap["data"]["items"][0]["done"], true);
        assert_eq!(snap["data"]["revision"], 2);
        for bad in [
            "http://example.com/v1/sync",
            "https://user@example.com/v1/sync",
            "https://example.com/v1/sync?a=1",
        ] {
            assert!(sync_request(bad.into(), key.clone(), None, None)
                .await
                .unwrap_err()
                .contains("HTTPS"));
        }
    });
    drop(child.stdin.take());
    assert!(child.wait().unwrap().success());
    std::fs::remove_dir_all(path).unwrap();
}

#[test]
fn embedded_account_login_logout_and_sync() {
    use super::auth_request;
    let path = std::env::temp_dir().join(format!(
        "tf-embedded-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let mut child = Command::new("node")
        .arg("agent/server/sync/local/embedded.mjs")
        .arg(&path)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let port = BufReader::new(child.stdout.take().unwrap())
        .lines()
        .next()
        .unwrap()
        .unwrap()
        .parse::<u16>()
        .unwrap();
    let url = format!("http://127.0.0.1:{port}/v1/sync");
    tauri::async_runtime::block_on(async {
        let login = |action: &str, device: &str| {
            auth_request(url.clone(),action.to_owned(),String::new(),Some(
            json!({"username":"test-local","password":"temp-only-fixture!","device":device}).to_string()))
        };
        let mac = login("register", "mac").await.unwrap();
        let win = login("login", "windows").await.unwrap();
        assert_eq!(mac["status"], 200);
        assert_eq!(win["status"], 200);
        let token = |v: &Value| v["data"]["token"].as_str().unwrap().to_owned();
        assert!(token(&mac) != token(&win));
        let me = auth_request(url.clone(), "me".to_owned(), token(&win), None)
            .await
            .unwrap();
        assert_eq!(me["data"]["id"], mac["data"]["id"]);
        let body=json!({"base":0,"op":"c0000000-0000-4000-8000-000000000001","items":[{
            "id":"d0000000-0000-4000-8000-000000000001","parent":null,"title":"账号清单","note":"",
            "done":false,"paused":false,"deadline":null,"color":0,"symbol":null,"character":null,"rank":0,"deleted":null
        }]}).to_string();
        assert_eq!(
            sync_request(url.clone(), token(&mac), Some(body), None)
                .await
                .unwrap()["status"],
            200
        );
        let snap = sync_request(url.clone(), token(&win), None, None)
            .await
            .unwrap();
        assert_eq!(snap["data"]["items"][0]["title"], "账号清单");
        let revoke = json!({"id":win["data"]["session"]}).to_string();
        assert_eq!(
            auth_request(url.clone(), "revoke".to_owned(), token(&mac), Some(revoke))
                .await
                .unwrap()["status"],
            200
        );
        assert_eq!(
            sync_request(url.clone(), token(&win), None, None)
                .await
                .unwrap()["status"],
            401
        );
        assert_eq!(
            auth_request(
                url.clone(),
                "logout".to_owned(),
                token(&mac),
                Some("{}".to_owned())
            )
            .await
            .unwrap()["status"],
            200
        );
        assert_eq!(
            sync_request(url.clone(), token(&mac), None, None)
                .await
                .unwrap()["status"],
            401
        );
    });
    drop(child.stdin.take());
    assert!(child.wait().unwrap().success());
    std::fs::remove_dir_all(path).unwrap();
}
