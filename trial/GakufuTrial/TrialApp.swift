import SwiftUI

/// A trial of one question: whether real iOS bars, sheets, menus, and haptics
/// round Gakufu's own page are a difference that can be felt. It shows the live
/// page, and a small switch at the right edge goes between its faces.
@main
struct TrialApp: App {
    var body: some Scene {
        WindowGroup {
            Faces()
        }
    }
}

/// The ways the app shows the page.
enum Face: String, CaseIterable, Identifiable {
    /// The page alone, edge to edge, as any app that only holds a page has it.
    case page
    /// The page with the system's bars, sheet, and menu in place of its own.
    case bars
    /// The page alone with a PencilKit layer over it, to write on.
    case writing

    var id: Self { self }

    var name: String {
        switch self {
        case .page: "The page alone"
        case .bars: "With iOS bars"
        case .writing: "Write with PencilKit"
        }
    }

    /// The faces this device has. Writing is an iPad's, where the Pencil is.
    @MainActor static var offered: [Face] {
        UIDevice.current.userInterfaceIdiom == .pad ? allCases : [.page, .bars]
    }
}

/// The page, in the face that was last chosen, under the switch between them.
struct Faces: View {
    @AppStorage("face") private var face = Face.page
    @Environment(\.scenePhase) private var scenePhase
    @State private var page = Page()
    @State private var showsOptions = false

    /// Whether the system's bars are shown: in their face, on the screens of
    /// the page whose own bars the app stands in for.
    private var showsBars: Bool {
        face == .bars && page.screen.kind != .other
    }

    var body: some View {
        NavigationStack {
            // The page lies under the bars, from edge to edge, and is told how
            // far they cover it. The keyboard is the page's own to make room for.
            GeometryReader { proxy in
                PageView(page: page)
                    .ignoresSafeArea()
                    .onChange(of: proxy.safeAreaInsets, initial: true) {
                        page.show(face, covered: proxy.safeAreaInsets)
                    }
                    .onChange(of: face) {
                        page.show(face, covered: proxy.safeAreaInsets)
                    }
            }
            .ignoresSafeArea(.keyboard)
            .navigationTitle(page.screen.kind == .score ? page.screen.title : "Gakufu")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if page.screen.kind == .score {
                    scoreBars
                } else {
                    libraryBars
                }
            }
            .toolbarVisibility(showsBars ? .visible : .hidden, for: .navigationBar, .bottomBar)
        }
        .overlay {
            if face == .writing {
                WritingLayer()
            }
        }
        .overlay {
            if page.isMissing {
                MissingPage(page: page)
            }
        }
        .overlay(alignment: .trailing) {
            FaceSwitch(face: $face)
        }
        .sheet(isPresented: $showsOptions) {
            OptionsSheet(page: page)
        }
        .sensoryFeedback(.impact(weight: .light), trigger: page.presses)
        .preferredColorScheme(page.screen.colorScheme)
        .onChange(of: scenePhase) {
            if scenePhase != .active {
                page.keepAddress()
            }
        }
    }

    /// Round a score: the way back and its name, its menu and Options, and
    /// under it Edit and Play.
    @ToolbarContentBuilder private var scoreBars: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            Button {
                page.back()
            } label: {
                Label(page.screen.back, systemImage: "chevron.backward")
            }
        }
        ToolbarItemGroup(placement: .topBarTrailing) {
            Menu("Score", systemImage: "ellipsis") {
                Section {
                    Button("From the start", systemImage: "backward.end") {
                        page.choose("From the start")
                    }
                    Button("Repeat", systemImage: "repeat") {
                        page.choose("Repeat")
                    }
                }
                Section {
                    Button("Fingering", systemImage: "hand.raised") {
                        page.choose("Fingering")
                    }
                    Button("Piano", systemImage: "pianokeys") {
                        page.choose("Piano")
                    }
                }
            }
            optionsButton
        }
        ToolbarItemGroup(placement: .bottomBar) {
            Button(page.screen.isEditing ? "Done" : "Edit") {
                page.edit()
            }
            Spacer()
            // The page has nothing that plays while a score is changed.
            Button(
                page.screen.play == "Pause" ? "Pause" : "Play",
                systemImage: page.screen.play == "Pause" ? "pause.fill" : "play.fill"
            ) {
                page.press("Play", "Pause", "Loading")
            }
            .disabled(page.screen.play.isEmpty)
        }
    }

    /// Round the library: Options, and under it what the page's own bar has.
    @ToolbarContentBuilder private var libraryBars: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            optionsButton
        }
        ToolbarItemGroup(placement: .bottomBar) {
            Button("Import", systemImage: "square.and.arrow.down") {
                page.press("Import")
            }
            Button("Search", systemImage: "magnifyingglass") {
                page.press("Search")
            }
            Button("Tools", systemImage: "metronome") {
                page.press("Tools")
            }
            Spacer()
            Button("New", systemImage: "plus") {
                page.press("New")
            }
        }
    }

    private var optionsButton: some View {
        Button("Options", systemImage: "slider.horizontal.3") {
            page.feel()
            showsOptions = true
        }
    }
}

/// What stands over everything while the page did not load, in place of an
/// empty screen.
struct MissingPage: View {
    let page: Page

    var body: some View {
        ContentUnavailableView {
            Label("Gakufu didn't load", systemImage: "wifi.slash")
        } description: {
            Text("It needs the internet. The app keeps trying by itself.")
        } actions: {
            Button("Try again") {
                page.tryAgain()
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(.background)
    }
}

/// The switch between the faces: a short line at the right edge, half way up,
/// which opens the list of them. It is small so that it is out of the way of
/// the page, and the same in every face.
struct FaceSwitch: View {
    @Binding var face: Face

    var body: some View {
        Menu {
            Picker("Face", selection: $face) {
                ForEach(Face.offered) { face in
                    Text(face.name).tag(face)
                }
            }
        } label: {
            Capsule()
                .fill(Color.gray.opacity(0.6))
                .frame(width: 5, height: 40)
                .padding(.vertical, 8)
                .padding(.leading, 14)
                .padding(.trailing, 3)
                .contentShape(Rectangle())
        }
        .accessibilityLabel("Face")
    }
}

/// Options as a sheet of the system's, with real switches for a few of the
/// page's settings. Each is set where the page itself keeps it, and the page
/// behind shows it at once. The rest are in the page's own Options.
struct OptionsSheet: View {
    let page: Page
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section("On every score") {
                    Toggle("Measure numbers", isOn: isShown("measureNumbers"))
                    Toggle("Small 8 on the clef", isOn: isShown("octaveMarks"))
                    Picker("Music size", selection: choice("scoreSize")) {
                        Text("Small").tag("small")
                        Text("Medium").tag("medium")
                        Text("Large").tag("large")
                    }
                    .pickerStyle(.segmented)
                }
                Section("Light or dark") {
                    Picker("Light or dark", selection: choice("theme")) {
                        Text("Auto").tag("system")
                        Text("Light").tag("light")
                        Text("Dark").tag("dark")
                    }
                    .pickerStyle(.segmented)
                }
                Section {
                    Button("All of Gakufu's options") {
                        dismiss()
                        page.press("Options")
                    }
                }
            }
            .navigationTitle("Options")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        dismiss()
                    }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    /// One of the page's settings, as the choice that is made of it.
    private func choice(_ key: String) -> Binding<String> {
        Binding {
            page.screen.settings[key] ?? ""
        } set: { choice in
            page.set(key, to: choice)
        }
    }

    /// One of the page's settings that is either shown or hidden, as a switch.
    private func isShown(_ key: String) -> Binding<Bool> {
        Binding {
            page.screen.settings[key] == "shown"
        } set: { isShown in
            page.set(key, to: isShown ? "shown" : "hidden")
        }
    }
}
