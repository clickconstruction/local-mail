// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. https://mozilla.org/MPL/2.0/
//
// swift Tests/OutlookReturn/main.swift /path/to/built/dashboard
// Drive the production bundle on a synthetic return from Microsoft. No provider,
// mail server, persistent web view storage or real mail account is involved.
import Cocoa
import WebKit

final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    var shares = 0
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        let request = message.body as? [String: Any]
        switch request?["op"] as? String {
        case "accountSharing":
            switch request?["action"] as? String {
            case "share":
                shares += 1
                replyHandler(true, nil)
            case "list":
                replyHandler(["peers": ["example"], "shared": [], "linked": [], "paused": [],
                              "incoming": [], "generation": 0] as [String: Any], nil)
            default: replyHandler(nil, "Unexpected action")
            }
        case "suggestedMoveCount": replyHandler(0, nil)
        default: replyHandler(true, nil)
        }
    }
}

guard CommandLine.arguments.count == 2 else { exit(2) }
let assets = URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent("assets")
let files = try FileManager.default.contentsOfDirectory(at: assets, includingPropertiesForKeys: nil)
guard let bundle = files.first(where: { $0.lastPathComponent.hasPrefix("index-") && $0.pathExtension == "js" })
else { exit(2) }
let js = try String(contentsOf: bundle, encoding: .utf8)
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let cases = [("success", false), ("success", true), ("error", true)]
var current: WKWebView?

func run(_ index: Int) {
    guard index < cases.count else { exit(0) }
    let (status, share) = cases[index]
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    let bridge = Bridge()
    config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "mailActions")
    let view = WKWebView(frame: NSMakeRect(0, 0, 1100, 740), configuration: config)
    current = view
    let fixture = """
    window.faults = 0; window.reads = 0; window.replacements = 0;
    window.addEventListener('error', () => window.faults++);
    window.addEventListener('unhandledrejection', () => window.faults++);
    const replace = history.replaceState.bind(history);
    history.replaceState = (...args) => {
        if (args[2] != null) window.replacements++;
        return replace(...args);
    };
    const email = 'studio@example.test';
    if (\(share)) sessionStorage.setItem('sharing-after-microsoft',
        JSON.stringify({email,at:Date.now(),peers:['example']}));
    window.EventSource = class { addEventListener() {} close() {} };
    window.fetch = async url => {
        const path = new URL(url,location.href).pathname;
        if (path.endsWith('/emails')) return new Promise(() => {});
        let response = {accounts:[],folders:[],emails:[],messages:[],items:[],models:[],jobs:[],data:[],providers:[]};
        if (path.endsWith('/accounts')) {
            window.reads++;
            if (\(share)) await new Promise(r => setTimeout(r, 60));
            response.accounts = [{id:email,account_name:'Studio',email_address:email,is_active:true,
                is_default:true,imap_host:'example.test',imap_port:993,oauth_provider:'microsoft'}];
        }
        return new Response(JSON.stringify(response), {status:200,headers:{'Content-Type':'application/json'}});
    };
    """
    let safe = js.replacingOccurrences(of: "</script", with: "<\\/script", options: .caseInsensitive)
    let html = """
    <!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:"></head>
    <body><div id="root"></div><script>\(fixture)</script><script type="module">\(safe)</script></body></html>
    """
    let url = "http://127.0.0.1:9467/?oauth=\(status)&email=studio%40example.test&message=Cancelled&keep=1"
    view.loadHTMLString(html, baseURL: URL(string: url))
    let check = """
    (() => ({
      reads: window.reads, replacements: window.replacements, faults: window.faults,
      accounts: !!document.querySelector('[data-testid="top-bar"]') && document.body.innerText.includes('Email Accounts')
          && document.body.innerText.includes('Studio'),
      clean: location.search === '?keep=1' && !sessionStorage.getItem('sharing-after-microsoft'),
      feedback: document.body.innerText.includes('\(status == "success" ? "OAuth Successful" : "OAuth Failed")')
    }))()
    """
    func inspect(_ attempts: Int) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
            view.evaluateJavaScript(check) { result, _ in
                let fields = result as? [String: Any] ?? [:]
                let ok = fields["reads"] as? Int == 1 && fields["replacements"] as? Int == 1 &&
                    fields["faults"] as? Int == 0 && fields["accounts"] as? Bool == true &&
                    fields["clean"] as? Bool == true && fields["feedback"] as? Bool == true &&
                    bridge.shares == (share && status == "success" ? 1 : 0)
                if attempts < 3 || (!ok && attempts < 12) { inspect(attempts + 1); return }
                print(status, "opt-in", share, fields, "shares", bridge.shares)
                guard ok else { exit(1) }
                run(index + 1)
            }
        }
    }
    inspect(0)
}
run(0)
DispatchQueue.main.asyncAfter(deadline: .now() + 25) { exit(3) }
app.run()
