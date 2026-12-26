import AVFoundation
import UIKit
import WebKit

/// WordSplit as a native app: the same pages as the website, bundled inside and
/// shown full screen. Nothing is loaded from the network.
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Mix with the user's music, and respect the silent switch.
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = WebViewController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}

/// Serves the bundled files at wordsplit://app/. A real origin, unlike file://,
/// so saved progress and added memes have somewhere to live.
final class BundledFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "wordsplit"
    static let home = URL(string: "wordsplit://app/index.html")!

    private let root = Bundle.main.bundleURL.appendingPathComponent("web").standardizedFileURL
    private let types = [
        "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
        "txt": "text/plain; charset=utf-8", "webmanifest": "application/manifest+json",
        "png": "image/png", "jpg": "image/jpeg", "woff2": "font/woff2"
    ]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let headers = [
            "Content-Type": types[file.pathExtension] ?? "application/octet-stream",
            "Content-Length": String(data.count),
            "Cache-Control": "no-cache"
        ]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class WebViewController: UIViewController, WKUIDelegate, WKNavigationDelegate {
    private var webView: WKWebView!
    private var themeWatch: NSKeyValueObservation?
    private var darkPage = false

    override var preferredStatusBarStyle: UIStatusBarStyle { darkPage ? .lightContent : .darkContent }

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BundledFiles(), forURLScheme: BundledFiles.scheme)
        config.allowsInlineMediaPlayback = true
        webView = WKWebView(frame: .zero, configuration: config)
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.allowsBackForwardNavigationGestures = true // the way back from a licence page
        webView.scrollView.contentInsetAdjustmentBehavior = .never // the page handles the notch itself
        webView.isOpaque = false
        webView.backgroundColor = UIColor(named: "Page")
        view = webView
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        // The page can be a chalkboard while the phone is in light mode, so the
        // clock and battery follow the page rather than the phone.
        themeWatch = webView.observe(\.themeColor, options: [.initial, .new]) { [weak self] web, _ in
            guard let self, let color = web.themeColor else { return }
            var white: CGFloat = 1
            color.getWhite(&white, alpha: nil)
            self.darkPage = white < 0.5
            web.backgroundColor = color
            self.setNeedsStatusBarAppearanceUpdate()
        }
        webView.load(URLRequest(url: BundledFiles.home))
    }

    // MARK: links

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, url.scheme == "https" || url.scheme == "http" else {
            return decisionHandler(.allow)
        }
        UIApplication.shared.open(url) // photo credits and WordNet open in Safari
        decisionHandler(.cancel)
    }

    // The system stops the page when memory runs low. Without this it stays blank.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    // MARK: confirm(), which a web view ignores unless the app draws it

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .destructive) { _ in completionHandler(true) })
        present(alert, animated: true)
    }
}
