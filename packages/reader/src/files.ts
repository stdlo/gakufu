// The files the reader runs on, as the app serves them under `reader/`:
// fetched the first time a page is read, never when the app starts.
//
// The large ones are in no package, so the build downloads them from where
// their makers publish them and checks each against the SHA-256 written
// here. The rest are copied out of the packages named in `package.json`,
// but for the worker's script and ONNX Runtime's WebAssembly, which the
// build makes and names itself. A folder is named after the version it
// holds, so a browser that kept one version never takes it for the next.

export const PYODIDE = 'pyodide-314.0.8/'
export const PDFJS = 'pdfjs-dist-6.5.438/'
export const PDFJS_FONTS = `${PDFJS}fonts/`
export const HOMR = 'homr-1.0.0/'

const PYODIDE_RELEASE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/'
const HOMR_MODELS =
  'https://github.com/liebharc/homr/releases/download/onnx_checkpoints/'

export type Download = {
  // Where the app serves it, under `reader/`.
  name: string
  from: string
  sha256: string
  bytes: number
}

// Python packages built for Pyodide, which Pyodide loads by the names its
// own list of packages gives them.
const PACKAGES: Download[] = [
  {
    name: 'numpy-2.4.6-cp314-cp314-pyemscripten_2026_0_wasm32.whl',
    sha256: 'a292c1f5d7d8a2208cd5e94fc467604c131cabcd2fc14fed6eefde121e7fabdf',
    bytes: 2_960_568,
  },
  {
    name: 'opencv_python-4.11.0.86-cp314-cp314-pyemscripten_2026_0_wasm32.whl',
    sha256: '469a8ba6758ec4e0bce12436da977a1db3a953e320927c3f55ca6233a5d20acf',
    bytes: 10_675_764,
  },
  {
    name: 'pillow-12.2.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl',
    sha256: 'e29838b7a756e4ee0f27a9cfa9a387ee0dfa2e9dd44be2dd595130b9f9d93ac3',
    bytes: 1_037_806,
  },
  {
    name: 'typing_extensions-4.15.0-py3-none-any.whl',
    sha256: '4fec68770a05408e668a4fa53d6bf4f0f684b9dacf820c7c5d6e97d3ad225e29',
    bytes: 44_613,
  },
].map((file) => ({
  ...file,
  from: PYODIDE_RELEASE + file.name,
  name: PYODIDE + file.name,
}))

// The Python packages Pyodide is asked for, which are the files above.
export const PYTHON_PACKAGES = [
  'numpy',
  'opencv-python',
  'pillow',
  'typing-extensions',
]

export const HOMR_WHEEL: Download = {
  name: `${HOMR}homr-1.0.0-py3-none-any.whl`,
  from: 'https://files.pythonhosted.org/packages/d1/64/327b2a0b985822796d187ed743c6bf34cbbedbb84d972f61153b0b9f351e/homr-1.0.0-py3-none-any.whl',
  sha256: '99085af8454d4e5dcc942feb6b1dbb937b79a0f133f478d12e81ae226548d54b',
  bytes: 142_709,
}

// A model of homr's: a zip of one `.onnx` file, served as homr publishes
// it, since unzipped they are 19 MB more to fetch.
export type Model = Download & {
  // The size of the file in the zip.
  unzipped: number
}

function published(file: Omit<Model, 'from'>): Model {
  return {
    ...file,
    from: HOMR_MODELS + file.name,
    name: HOMR + file.name,
  }
}

// What finds the staves of a page, and which of them are played together.
export const FINDING_MODELS = [
  {
    name: 'segnet_308-3296ccd40960f90ca6ab9c035cca945675d30a0f.zip',
    sha256: '1d4277354a8397a6830ef1279232e6d989c2d254b7451525e53ff3d3754b1f70',
    bytes: 53_214_519,
    unzipped: 57_311_361,
  },
  {
    name: 'staff_relations_pdmx2-cc40992a36690003f7ed2bebe197016f19242fa6.zip',
    sha256: 'd661c4c5b01d59e5a7a62d5d2f6e85ca59f511f752803fccbb71ec1fdc637034',
    bytes: 1_454_422,
    unzipped: 1_573_197,
  },
  {
    name: 'staff_pieces_h1-165e413e0edb2d8d2486e2bface8f345e6641ec9.zip',
    sha256: 'fab3364f98cb161ca7bbbd4ad71f0770b038b92a319a9fdd4604c3c745e34eb3',
    bytes: 1_272_760,
    unzipped: 1_378_747,
  },
].map(published)

// What reads the staves that are found.
export const READING_MODELS = [
  {
    name: 'encoder_pytorch_model_617-b37c78a93962ecd3b4d64c17c1e4e9452e695497.zip',
    sha256: '788a5a12836a4ec650ce1003f804ca9bcedfef748a2731bae403fd7be950cf89',
    bytes: 48_274_504,
    unzipped: 52_827_838,
  },
  {
    name: 'decoder_pytorch_model_617-b37c78a93962ecd3b4d64c17c1e4e9452e695497.zip',
    sha256: '92de68e9e5c83164e23c65b8e07f6ace3cc8df86eac26635bceeed7e6a33c978',
    bytes: 38_458_614,
    unzipped: 47_357_593,
  },
  {
    name: 'numbers_v1.zip',
    sha256: '9e110413494360be33db1653a403df90085f2cf3e73e6b34cfa7519fdd027473',
    bytes: 13_227_995,
    unzipped: 14_226_192,
  },
].map(published)

export const DOWNLOADS: Download[] = [
  ...PACKAGES,
  HOMR_WHEEL,
  ...FINDING_MODELS,
  ...READING_MODELS,
]

// What is copied from an installed package: the package, the folder of it
// the files are in, and the files.
export const COPIES: { to: string; from: string; files: string[] }[] = [
  {
    to: PYODIDE,
    from: 'pyodide/',
    files: [
      'pyodide.asm.mjs',
      'pyodide.asm.wasm',
      'pyodide-lock.json',
      'python_stdlib.zip',
    ],
  },
  {
    // What pdf.js decodes the pictures of a scanned PDF with.
    to: PDFJS,
    from: 'pdfjs-dist/wasm/',
    files: [
      'jbig2.wasm',
      'jbig2_nowasm_fallback.js',
      'openjpeg.wasm',
      'openjpeg_nowasm_fallback.js',
      'qcms_bg.wasm',
    ],
  },
  {
    // What pdf.js draws letters with whose font a PDF names and does not hold.
    // Those for Helvetica are under the GPL and not here: such letters are
    // drawn in the device's own font without serifs.
    to: PDFJS_FONTS,
    from: 'pdfjs-dist/standard_fonts/',
    files: [
      'FoxitDingbats.pfb',
      'FoxitFixed.pfb',
      'FoxitFixedBold.pfb',
      'FoxitFixedBoldItalic.pfb',
      'FoxitFixedItalic.pfb',
      'FoxitSerif.pfb',
      'FoxitSerifBold.pfb',
      'FoxitSerifBoldItalic.pfb',
      'FoxitSerifItalic.pfb',
      'FoxitSymbol.pfb',
    ],
  },
]
