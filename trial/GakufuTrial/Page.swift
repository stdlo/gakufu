import OSLog
import SwiftUI
import WebKit

/// What the page says is on its screen, as `page.js` tells it.
struct Screen: Decodable, Equatable {
    enum Kind: String, Decodable {
        /// A score that is read or changed, under the page's two round buttons.
        case score
        case library
        /// Any other screen, as the tuner's, which keeps its own bars.
        case other
    }

    /// Until the page says, the app opens on the library's bars.
    var kind = Kind.library
    /// The score's name.
    var title = ""
    /// Where the way back goes, as the page names it.
    var back = ""
    /// What the page's own button for playing says now, or nothing without one.
    var play = ""
    var isEditing = false
    /// The page's settings that the app shows, each with its choice.
    var settings: [String: String] = [:]

    /// Light or dark as the page is set, or as the system is.
    var colorScheme: ColorScheme? {
        switch settings["theme"] {
        case "light": .light
        case "dark": .dark
        default: nil
        }
    }
}

/// Gakufu's live page in a web view that keeps what the page stores, with what
/// passes between the page and the app.
@MainActor @Observable
final class Page: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    /// The only address the web view shows. Any other goes to the browser.
    static let home = "https://stdlo.github.io/gakufu/"

    /// Where the address is kept from one start of the app to the next.
    private static let addressKey = "address"

    private(set) var screen = Screen()
    /// How many presses on the app's own controls there were. Each is felt.
    private(set) var presses = 0

    @ObservationIgnored let webView: WKWebView
    @ObservationIgnored private let script: String
    @ObservationIgnored private let log = Logger(subsystem: "app.gakufu.trial", category: "page")

    override init() {
        guard let file = Bundle.main.url(forResource: "page", withExtension: "js"),
            let script = try? String(contentsOf: file, encoding: .utf8)
        else {
            fatalError("page.js is not in the app.")
        }
        self.script = script
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        // A press on the app's Play is no touch on the page, and still plays.
        configuration.mediaTypesRequiringUserActionForPlayback = []
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        configuration.userContentController.add(self, name: "trial")
        webView.navigationDelegate = self
        webView.uiDelegate = self
        // The page has the whole view, and keeps clear of the bars by itself.
        webView.scrollView.contentInsetAdjustmentBehavior = .never
    }

    /// Tells the page which face is on and how far the bars cover it, now and
    /// at the start of whatever it loads next. The first time, that is the
    /// page itself, which is loaded where the app last was.
    func show(_ face: Face, covered: EdgeInsets) {
        let name = face == .bars ? "bars" : "page"
        let call = "gakufuTrial.face('\(name)', \(covered.top), \(covered.bottom))"
        let controller = webView.configuration.userContentController
        controller.removeAllUserScripts()
        controller.addUserScript(
            WKUserScript(
                source: script + "\n" + call,
                injectionTime: .atDocumentStart,
                forMainFrameOnly: true
            )
        )
        if webView.url != nil {
            webView.evaluateJavaScript(call)
            return
        }
        let kept = UserDefaults.standard.string(forKey: Self.addressKey) ?? Self.home
        if let address = URL(string: kept.hasPrefix(Self.home) ? kept : Self.home) {
            webView.load(URLRequest(url: address))
        }
    }

    /// Keeps the page's address, so that the app opens where it was.
    func keepAddress() {
        guard let address = webView.url?.absoluteString, address.hasPrefix(Self.home) else {
            return
        }
        UserDefaults.standard.set(address, forKey: Self.addressKey)
    }

    /// Counts a press on one of the app's own controls, which is then felt.
    func feel() {
        presses += 1
    }

    /// Presses the page's own button of one of these names.
    func press(_ names: String...) {
        feel()
        call("press", names)
    }

    /// Chooses from the circle that the page's round button opens.
    func choose(_ name: String) {
        feel()
        call("choose", [name])
    }

    func back() {
        feel()
        call("back")
    }

    /// Starts changing the score, or ends it.
    func edit() {
        feel()
        call("edit")
    }

    /// Sets one of the page's settings where the page keeps them. It shows on
    /// the switch at once, before the page has said so. A switch of the
    /// system's is felt by itself.
    func set(_ key: String, to choice: String) {
        screen.settings[key] = choice
        call("set", [key, choice])
    }

    /// Calls one of the functions that `page.js` gives the page.
    private func call(_ function: String, _ values: [String] = []) {
        webView.callAsyncJavaScript(
            "gakufuTrial[name](...values)",
            arguments: ["name": function, "values": values],
            in: nil,
            in: .page
        )
    }

    // MARK: What the page tells the app

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard let told = message.body as? [String: String] else {
            return
        }
        if let missing = told["missing"] {
            log.notice("Not found on the page: \(missing, privacy: .public)")
        }
        if let json = told["screen"] {
            do {
                screen = try JSONDecoder().decode(Screen.self, from: Data(json.utf8))
            } catch {
                log.error("The page told of its screen in a way that was not read.")
            }
        }
    }

    // MARK: Where the page may go

    /// The web view shows Gakufu alone. A link to anywhere else, and one that
    /// opens a new window, goes to the system's browser. A download goes
    /// nowhere, since the trial keeps no files.
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction
    ) async -> WKNavigationActionPolicy {
        guard let address = navigationAction.request.url else {
            return .cancel
        }
        let isLink = address.scheme == "https" || address.scheme == "http"
        if navigationAction.shouldPerformDownload || !isLink {
            log.notice("Not opened: a download, or no page.")
            return .cancel
        }
        let staysHere = navigationAction.targetFrame != nil
        if staysHere && address.absoluteString.hasPrefix(Self.home) {
            return .allow
        }
        _ = await UIApplication.shared.open(address)
        return .cancel
    }

    /// The system ends a page it needs the memory of. It is loaded again.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    /// Gakufu may listen, once the system has asked. Nothing else is given.
    func webView(
        _ webView: WKWebView,
        decideMediaCapturePermissionsFor origin: WKSecurityOrigin,
        initiatedBy frame: WKFrameInfo,
        type: WKMediaCaptureType
    ) async -> WKPermissionDecision {
        let isGakufu = URL(string: Self.home)?.host == origin.host
        return isGakufu && type == .microphone ? .grant : .deny
    }
}

/// The page's web view, as a view of SwiftUI's.
struct PageView: UIViewRepresentable {
    let page: Page

    func makeUIView(context: Context) -> WKWebView {
        page.webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}
}
