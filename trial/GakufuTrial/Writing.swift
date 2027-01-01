import PencilKit
import SwiftUI

/// A sheet of PencilKit's over the page, for an iPad: its ink against the ink
/// of Gakufu's own pages. While writing is on, the sheet takes the Pencil and
/// the page under it takes nothing. While it is off, the page is used as ever
/// and the ink stays where it was written, on the screen and not on the page.
/// None of it is kept.
struct WritingLayer: View {
    @State private var isWriting = true
    /// Counts the sheets that were cleared. Each is a new one.
    @State private var sheet = 0

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            InkSheet(isWriting: isWriting)
                .id(sheet)
                .allowsHitTesting(isWriting)
                .ignoresSafeArea()
            HStack(spacing: 16) {
                Toggle("Write", systemImage: "pencil.tip", isOn: $isWriting)
                    .toggleStyle(.button)
                Button("Clear", systemImage: "trash") {
                    sheet += 1
                }
            }
            .padding(10)
            .background(.regularMaterial, in: Capsule())
            .padding(20)
        }
    }
}

/// PencilKit's canvas with nothing of its own behind the ink, and the
/// system's palette of tools while it is written on.
private struct InkSheet: UIViewRepresentable {
    let isWriting: Bool

    func makeCoordinator() -> PKToolPicker {
        PKToolPicker()
    }

    func makeUIView(context: Context) -> Canvas {
        let canvas = Canvas()
        canvas.isOpaque = false
        canvas.backgroundColor = .clear
        context.coordinator.addObserver(canvas)
        return canvas
    }

    func updateUIView(_ canvas: Canvas, context: Context) {
        context.coordinator.setVisible(isWriting, forFirstResponder: canvas)
        if isWriting {
            canvas.becomeFirstResponder()
        } else {
            canvas.resignFirstResponder()
        }
    }
}

/// A canvas that asks for the palette as soon as it is on the screen: before
/// that, no view can be the one the palette is shown for.
private final class Canvas: PKCanvasView {
    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window != nil {
            becomeFirstResponder()
        }
    }
}
