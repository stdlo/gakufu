// The recordings the sampled sounds are played from: each file's size and
// SHA-256, so the build knows it has the file that was chosen, and where it
// was copied from. None of them is among this repository's files: the
// build fetches the copies in its release, whose address is in `release.ts`,
// and `licences.txt` has their credits.

import type { SampledSound } from '../src/sounds.ts'

export type PinnedFile = {
  // The note the recording is of.
  midi: number
  // Where the file is in the repository it was published in.
  path: string
  bytes: number
  sha256: string
  // For a recording served in part: the first of its frames to keep, and
  // the one after the last. It is a long held note in a WAV file, too
  // large to serve whole, and its start and what follows are enough to
  // hold a note for as long as it is written.
  frames?: [number, number]
}

export type PinnedSet = {
  // The repository the files were published in, at the commit they were
  // copied from. It is the record of their source: nothing is fetched
  // from it.
  from: string
  files: PinnedFile[]
}

export const SAMPLE_SETS: Record<SampledSound, PinnedSet> = {
  'grand-piano': {
    from: 'https://raw.githubusercontent.com/Tonejs/audio/efd8296360f9526e379bfbe5c1698ff54d6a1d34/',
    files: [
      {
        midi: 21,
        path: 'salamander/A0.mp3',
        bytes: 113969,
        sha256:
          'f62d50bd977679e1316063866ece754604b8c214d73b7e3033372c75d9064c03',
      },
      {
        midi: 24,
        path: 'salamander/C1.mp3',
        bytes: 110199,
        sha256:
          'caba05f0be4d9f6030adcc033208b49ac54e47d58edc57b743085b095b4ea395',
      },
      {
        midi: 27,
        path: 'salamander/Ds1.mp3',
        bytes: 120625,
        sha256:
          '1c02b816b85d2fa938815fdf04d7d327ff20068f1aadc3c97052144c735afa0c',
      },
      {
        midi: 30,
        path: 'salamander/Fs1.mp3',
        bytes: 115010,
        sha256:
          '5cbb51d2a0a55a9ef3656671ca72e336856813949055bb6c189cf990655335cf',
      },
      {
        midi: 33,
        path: 'salamander/A1.mp3',
        bytes: 115061,
        sha256:
          '17fa1e363f9fad67c3357be54a6defc4fca5a5c2aada21de84b30254f9cb2f5b',
      },
      {
        midi: 36,
        path: 'salamander/C2.mp3',
        bytes: 110357,
        sha256:
          '7029a9e84f748433bc33d067ee13d37d0b866768f09ae6c7dac8e2e98e1e53ca',
      },
      {
        midi: 39,
        path: 'salamander/Ds2.mp3',
        bytes: 110796,
        sha256:
          'a106cdec93aa4e767e36809fc9cdaa6b92453fb9f18d5fc28ac4eb0f9f239ecd',
      },
      {
        midi: 42,
        path: 'salamander/Fs2.mp3',
        bytes: 102320,
        sha256:
          'dd34c708274eeba35da1fd99fc31ef904e390ff02f6864aefe8a13261f8a8327',
      },
      {
        midi: 45,
        path: 'salamander/A2.mp3',
        bytes: 81678,
        sha256:
          '20601d890f44a3c22499c7b61f52e571795df1fe5a01fac553dded7b6379e1d4',
      },
      {
        midi: 48,
        path: 'salamander/C3.mp3',
        bytes: 78036,
        sha256:
          'bb70dd921d81b3dda561c19b5c029292ae5a6fba1947e364bf274218ce19a9d1',
      },
      {
        midi: 51,
        path: 'salamander/Ds3.mp3',
        bytes: 78717,
        sha256:
          '4fe73ea3f2c59a1dbfb35cff1d9d8a9e38cb12ef39a91a13083729544cdafed5',
      },
      {
        midi: 54,
        path: 'salamander/Fs3.mp3',
        bytes: 77933,
        sha256:
          '960fefd90f56608b7edf958dadfeca893cff5744ab9034d61e419401fe45ce9c',
      },
      {
        midi: 57,
        path: 'salamander/A3.mp3',
        bytes: 74526,
        sha256:
          '8e108fe228e34e32f6b4e61efff732eec53058a9e6f05a8d8e719598b132c4f9',
      },
      {
        midi: 60,
        path: 'salamander/C4.mp3',
        bytes: 78718,
        sha256:
          '689eaa4c2fd7f29a2cc0e386eec462156d523a87d701269e5e2458e66056f4f6',
      },
      {
        midi: 63,
        path: 'salamander/Ds4.mp3',
        bytes: 73519,
        sha256:
          '663e8bb3e2d0fa23a30526dcd7ab0e42609c193c07025647ef46badcf81ec211',
      },
      {
        midi: 66,
        path: 'salamander/Fs4.mp3',
        bytes: 68219,
        sha256:
          '613652f5c96e35736ce6a46bc4ddb6ba1076d1fb16a35a4c22c14e67efdde57c',
      },
      {
        midi: 69,
        path: 'salamander/A4.mp3',
        bytes: 61148,
        sha256:
          'a62df24a2c84cea8d18c1fa8aca7c18c877ba2b76a00a591256fa74d3ce54ac3',
      },
      {
        midi: 72,
        path: 'salamander/C5.mp3',
        bytes: 68920,
        sha256:
          '2f5b0f7422063010fb379e684bfdf2daa3911dcd2251413d79fa2a53029fdc30',
      },
      {
        midi: 75,
        path: 'salamander/Ds5.mp3',
        bytes: 58179,
        sha256:
          'bf71096e653ab7ceca3914b9fd44d8c27fe83c162564c5db34bd06b94eb14b8c',
      },
      {
        midi: 78,
        path: 'salamander/Fs5.mp3',
        bytes: 51597,
        sha256:
          'ed2fdf543274ea72ddd4eb634a16356531a5f4040b2a60d34fb12a5c72cbf22f',
      },
      {
        midi: 81,
        path: 'salamander/A5.mp3',
        bytes: 45747,
        sha256:
          '9e5cee1fe9cf68b7193623d46a27c8956e572c1ff234ca0e11599b556050dec6',
      },
      {
        midi: 84,
        path: 'salamander/C6.mp3',
        bytes: 28065,
        sha256:
          '0d3232edd13ba69fd5caf4a295060ae0fd533b8a1433ae0a038644d70715c907',
      },
      {
        midi: 87,
        path: 'salamander/Ds6.mp3',
        bytes: 31395,
        sha256:
          'eb643014d9f926f1a5f9f51fc4a1ed8c07c6da36ce164d5b221d7b878a53f142',
      },
      {
        midi: 90,
        path: 'salamander/Fs6.mp3',
        bytes: 26478,
        sha256:
          'c584d2b4e96a37b12c920ed3212d149abedf25342389bfdc557b2fac847ab11c',
      },
      {
        midi: 93,
        path: 'salamander/A6.mp3',
        bytes: 30013,
        sha256:
          'b6064a657592c63c03561d2ce1092607c14e1d8091445d50065d0ec819ff6fbc',
      },
      {
        midi: 96,
        path: 'salamander/C7.mp3',
        bytes: 18963,
        sha256:
          '694b512fac99ba7f7290c045d9c18e94724a7ebcc319b937baabc62125814283',
      },
      {
        midi: 99,
        path: 'salamander/Ds7.mp3',
        bytes: 22136,
        sha256:
          'd51f4c51bed719f51e75ad22d5b9ac4b4d1a4749d02ef31ea03696de46fa5e77',
      },
      {
        midi: 102,
        path: 'salamander/Fs7.mp3',
        bytes: 22709,
        sha256:
          'e9ce71e0f7dc39c1d0033d656cf57e3aa8b303127147f194cc92b04e2b648a9f',
      },
      {
        midi: 105,
        path: 'salamander/A7.mp3',
        bytes: 18730,
        sha256:
          '751c0a0acd00bad6e52749063dac56a0def9870242b053c68ab45cbe8d083fc1',
      },
      {
        midi: 108,
        path: 'salamander/C8.mp3',
        bytes: 18914,
        sha256:
          'b4b5f321751b544ee7f0d6d3e3f1ef52873dd4a6aee91ba41e6c8e61e17a084c',
      },
    ],
  },
  'nylon-guitar': {
    from: 'https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/622c2f1c32c8cfce4158ddc3eb26e518ddef37e5/',
    files: [
      {
        midi: 38,
        path: 'samples/guitar-nylon/D2.mp3',
        bytes: 126484,
        sha256:
          '3bc63f909bfb14394df455c0406f61e365a10f95cd6825f88e09bb4171f4331e',
      },
      {
        midi: 40,
        path: 'samples/guitar-nylon/E2.mp3',
        bytes: 126484,
        sha256:
          'af94c24ff1726e3dfb6edb3459ece1332820f32db1554e0509a9c5c815e93a35',
      },
      {
        midi: 42,
        path: 'samples/guitar-nylon/Fs2.mp3',
        bytes: 101444,
        sha256:
          '24892219c3c5aecd8add54ef8ada0d82b431e65f84254002395a24332ee7341b',
      },
      {
        midi: 45,
        path: 'samples/guitar-nylon/A2.mp3',
        bytes: 126484,
        sha256:
          '0e20a4c2cb8451919121c19815f8fe9b2a3003ee823a26a55790dd16bd640ea8',
      },
      {
        midi: 47,
        path: 'samples/guitar-nylon/B2.mp3',
        bytes: 126484,
        sha256:
          'f96606207e6f0fb28947f29270c04998686d0146798d893f456e07026f20e680',
      },
      {
        midi: 50,
        path: 'samples/guitar-nylon/D3.mp3',
        bytes: 126484,
        sha256:
          'aaeb2afa295e5d1733fe5b475851d590b56d7dfe26d841cb56272cd6867716c6',
      },
      {
        midi: 52,
        path: 'samples/guitar-nylon/E3.mp3',
        bytes: 101444,
        sha256:
          '4e0b483c3ab384af8dd90824a04db68e382240c484c3ab10803ba7863f6aed87',
      },
      {
        midi: 55,
        path: 'samples/guitar-nylon/G3.mp3',
        bytes: 76404,
        sha256:
          '85cbc7aeb84956c5b30333d73fedb57f1c393d04302684566ca77523015a6449',
      },
      {
        midi: 57,
        path: 'samples/guitar-nylon/A3.mp3',
        bytes: 76404,
        sha256:
          'a4b25e648ce07f79ecb0c00f8a788add2a77e19163cd656ca48e10713854a5ea',
      },
      {
        midi: 59,
        path: 'samples/guitar-nylon/B3.mp3',
        bytes: 76404,
        sha256:
          '9e4b3df9cda03761dc093b910000bfc68083d9ce40605fdd2af370140521f2cd',
      },
      {
        midi: 61,
        path: 'samples/guitar-nylon/Cs4.mp3',
        bytes: 76404,
        sha256:
          'a4cc76204d938edb2190d70a16d916bdbc1db12ec751fe9b5f1edb38dd0e0527',
      },
      {
        midi: 64,
        path: 'samples/guitar-nylon/E4.mp3',
        bytes: 76404,
        sha256:
          '3f95d206021f8935d79da1f1b5bffe45c17f8dbfb598148e6a3ac4999cb0fa0b',
      },
      {
        midi: 66,
        path: 'samples/guitar-nylon/Fs4.mp3',
        bytes: 76404,
        sha256:
          '33a2f0b2ccee800cae58bfdbbd2680fdabd866548efbb9e2696a5462a0e433c5',
      },
      {
        midi: 69,
        path: 'samples/guitar-nylon/A4.mp3',
        bytes: 76404,
        sha256:
          '3436e55cf99281a40467dce558ea3009b929080d837193492fb110b7afd348e7',
      },
      {
        midi: 71,
        path: 'samples/guitar-nylon/B4.mp3',
        bytes: 76404,
        sha256:
          '74cbac2107e258ff27198e87081a76677ca8820e0b257db004eb979429f47469',
      },
      {
        midi: 73,
        path: 'samples/guitar-nylon/Cs5.mp3',
        bytes: 38844,
        sha256:
          'a8c85d0ea7188ed1f7794a7ce96c462824f89f5b2f153052f9b9c438e4c2b2e5',
      },
      {
        midi: 76,
        path: 'samples/guitar-nylon/E5.mp3',
        bytes: 36340,
        sha256:
          '9ab5b711d43f7bd0cf5a7ec2c5d5a382c701b0258341a0a4483ccb377c4fd63c',
      },
      {
        midi: 78,
        path: 'samples/guitar-nylon/Fs5.mp3',
        bytes: 38844,
        sha256:
          '259a7b727dce9d31e12316dff887148360de02aec774ea999d47bd399388f0fe',
      },
      {
        midi: 81,
        path: 'samples/guitar-nylon/A5.mp3',
        bytes: 38844,
        sha256:
          'b64c9c52964afcf1749c0c79cab1e035083a9caade9f604a618c36830a3f24d2',
      },
    ],
  },
  'steel-guitar': {
    from: 'https://raw.githubusercontent.com/gleitz/midi-js-soundfonts/044fab8e1456bfafc5776e86dfd6bb8697149aef/',
    files: [
      {
        midi: 38,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/D2.mp3',
        bytes: 16745,
        sha256:
          '386759d527aa874b0876b8a8de2ac9348d9d2269e9e5b3f98478e28114426998',
      },
      {
        midi: 39,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Eb2.mp3',
        bytes: 17083,
        sha256:
          'f2e8358e384577cc7f38fbacb775ece1670a55c004b1af092fbdf31fd4e2d479',
      },
      {
        midi: 40,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/E2.mp3',
        bytes: 17057,
        sha256:
          'be69779ff6821ee4cd0e5246f494bcaf3579540456ee0fdda118f3c1bc5266a2',
      },
      {
        midi: 41,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/F2.mp3',
        bytes: 17161,
        sha256:
          'd91e518c44aaff5fc09c59dc5b23dbcdef9d92224683555a470ff04578c36fa5',
      },
      {
        midi: 42,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Gb2.mp3',
        bytes: 16927,
        sha256:
          '59a1b5edbfc3a3dabdbd49f94051d89440c2366a853ded9ac343cefaf1265000',
      },
      {
        midi: 43,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/G2.mp3',
        bytes: 17135,
        sha256:
          '062de598b9ee343f5ee7d5e8f7c0aa4eec2fc8092032a00d7900370baba6787e',
      },
      {
        midi: 44,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Ab2.mp3',
        bytes: 17967,
        sha256:
          '4ff703efe448dcd601063fd900fffac459c5677462bae5a042e851d41acc09cc',
      },
      {
        midi: 45,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/A2.mp3',
        bytes: 17837,
        sha256:
          '8b8bdfd75cf1d0583da9841beca08d0408d3fb119e19c90607701b0dc5cc69c7',
      },
      {
        midi: 46,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Bb2.mp3',
        bytes: 17837,
        sha256:
          '9f1797a335a87119c0007a748ca044f4649cd9d43897e58b469d6e2d05c1a3e4',
      },
      {
        midi: 47,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/B2.mp3',
        bytes: 18123,
        sha256:
          'dee03afe05dbcfd8fa29e2367b0217a84e98ee03ff37aeca8b4fe9fb1b08b121',
      },
      {
        midi: 48,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/C3.mp3',
        bytes: 17811,
        sha256:
          '9a2c4bffebb21a09f9e565e3944068c007de20ffc7a63ca08f889c4c92774d8e',
      },
      {
        midi: 49,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Db3.mp3',
        bytes: 19501,
        sha256:
          '7d06b16621c095e127f0a7b5e37c139e464c97b48cb103113a2616c691bfaead',
      },
      {
        midi: 50,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/D3.mp3',
        bytes: 19527,
        sha256:
          '86b157ea5190bd6834c1f59e7b3653ba1f16741a3bc4e2db1065c0fe341e6aab',
      },
      {
        midi: 51,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Eb3.mp3',
        bytes: 19631,
        sha256:
          '523de7b8570d1dbebd4a3d86c4a9e18be388f4742370717d85c26b7763d54781',
      },
      {
        midi: 52,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/E3.mp3',
        bytes: 19241,
        sha256:
          'b691c0e581e7980c11eb4a71521cbd398c58d5bbe033114c6e4a4b4af2890f46',
      },
      {
        midi: 53,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/F3.mp3',
        bytes: 19969,
        sha256:
          '783e17d1de24a7f6b89b1c886149e6130582c48ab1b981f2d053624edf81f2c9',
      },
      {
        midi: 54,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Gb3.mp3',
        bytes: 19111,
        sha256:
          '845a7cece4be99bc4224aff6a60255051a926a7382134301b807197fa6ac6052',
      },
      {
        midi: 55,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/G3.mp3',
        bytes: 19553,
        sha256:
          '8b3bf7c3fdff64762d4f5cfef7c1ccba7df7e4366a86faed371edf42f6532304',
      },
      {
        midi: 56,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Ab3.mp3',
        bytes: 19059,
        sha256:
          '9b463421178cbaadc0af910bb7809b12c1a0682f75e551355154d3f3cd6da1f0',
      },
      {
        midi: 57,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/A3.mp3',
        bytes: 19709,
        sha256:
          '7bcdfe94901191a84a25ba9714a04fd91a2d6f03d9872e2fb82f7c82563d5597',
      },
      {
        midi: 58,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Bb3.mp3',
        bytes: 19007,
        sha256:
          '1a3daf708b6a5222782bf764eb4dc9137ff0fc14273ddc0145cc951f4100a997',
      },
      {
        midi: 59,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/B3.mp3',
        bytes: 19865,
        sha256:
          '2e4c26ca80afcef62e23a8939c91233cd98314151a7781ba0d2ce561bc54f1c4',
      },
      {
        midi: 60,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/C4.mp3',
        bytes: 19709,
        sha256:
          '4ba12a8430417799facfd287185a2e3bc4d1114f5903f0f475cc3bca1d3425ed',
      },
      {
        midi: 61,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Db4.mp3',
        bytes: 19371,
        sha256:
          'b78fc3cb3f06c451baf47af5833db56df6106fa7373164586ad47d4529c331c0',
      },
      {
        midi: 62,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/D4.mp3',
        bytes: 19397,
        sha256:
          'd7d3a8ca255e9f1d385e4329a67561b0e1ca22cd8d7726bfc4a032380b257690',
      },
      {
        midi: 63,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Eb4.mp3',
        bytes: 20905,
        sha256:
          '49eabe3ff0d38ccc9407dd1bd367a52b8d2e90c3eaf3595bf5026770f6cffb1c',
      },
      {
        midi: 64,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/E4.mp3',
        bytes: 21321,
        sha256:
          '6112ea351fa24c140b2149cd99f17e837982314ab74565a5a0869c5d126a37a0',
      },
      {
        midi: 65,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/F4.mp3',
        bytes: 21425,
        sha256:
          'bfc104509e5ef4ea62df9c7a2f30628f26a2a524f5ac83b15a4eed05742034dd',
      },
      {
        midi: 66,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Gb4.mp3',
        bytes: 21607,
        sha256:
          '35384496c9ba5894a31bbf53a40b849151ccf266790889c08b7603f9b546abb7',
      },
      {
        midi: 67,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/G4.mp3',
        bytes: 21763,
        sha256:
          '6f78cc80254fd5ad69c60958e10073d3b895c028318f9b188a3640391f44cf9b',
      },
      {
        midi: 68,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Ab4.mp3',
        bytes: 17551,
        sha256:
          '22680ef8fb9a9fb05108b4773785a2afc7cd7eb49a2bbf673041f5009432804e',
      },
      {
        midi: 69,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/A4.mp3',
        bytes: 17343,
        sha256:
          '0f46d341b731dfa7c68bb06992f3c52c56425f89f2cfcd79aa02aedae6b8b75b',
      },
      {
        midi: 70,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Bb4.mp3',
        bytes: 17499,
        sha256:
          '2e7e0804fe05af7a0c1a2016124323d91220fcd92306a551b8c9fe07d790f2ac',
      },
      {
        midi: 71,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/B4.mp3',
        bytes: 17161,
        sha256:
          '1a56116d260b772683a90ddd630b8e66716c81ae489c5c93c4ccbba64953b3c2',
      },
      {
        midi: 72,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/C5.mp3',
        bytes: 16901,
        sha256:
          'bac4fd5b3824e6ad677ff716e4dfe2b666686a74e726235ee87fc4a92e285658',
      },
      {
        midi: 73,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Db5.mp3',
        bytes: 16745,
        sha256:
          '1ba7eed2f0e52552d969d84381746c4820aa8aea8158982903cb5a46a6a85631',
      },
      {
        midi: 74,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/D5.mp3',
        bytes: 16563,
        sha256:
          '5c49f87885f52db64418d7b479a3742a67c121729fb4a09776616cc78c81e3a8',
      },
      {
        midi: 75,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Eb5.mp3',
        bytes: 16381,
        sha256:
          '5a51760e7b2134ef6c7171f0d6cef51ef6b3829185784def8dbabd1a884a4a3b',
      },
      {
        midi: 76,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/E5.mp3',
        bytes: 16121,
        sha256:
          '14fdca86bc9016fe8fc9d805774b121b483437e8d299528b0007f55a48679c10',
      },
      {
        midi: 79,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/G5.mp3',
        bytes: 15991,
        sha256:
          '5f81a28561a41498daba8eb6174cf61cde3cfc2c3226aa7b572661bb9d2fa863',
      },
      {
        midi: 82,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Bb5.mp3',
        bytes: 15731,
        sha256:
          'bb5d2f86ca868931516a69d7340c4b4466e1b440309925dec3e70102074dfc59',
      },
      {
        midi: 85,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/Db6.mp3',
        bytes: 14821,
        sha256:
          '9dad0da80ae8bfcb35f487051195e8147c1b5b880ebe611c744bcd269ad2083d',
      },
      {
        midi: 88,
        path: 'FluidR3_GM/acoustic_guitar_steel-mp3/E6.mp3',
        bytes: 15029,
        sha256:
          '7d3fef8f0d58bb269d1c8e51a10fc27ed7aa63600991f7167f1fd51e54b50408',
      },
    ],
  },
  flute: {
    from: 'https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/622c2f1c32c8cfce4158ddc3eb26e518ddef37e5/',
    files: [
      {
        midi: 60,
        path: 'samples/flute/C4.mp3',
        bytes: 190962,
        sha256:
          'd6837b9e7c524e7b733a11530d930316d85a91cd80dbba38a497047624bb63e3',
      },
      {
        midi: 64,
        path: 'samples/flute/E4.mp3',
        bytes: 255440,
        sha256:
          '39fa9c7004bc2d168c98839475cc52448abdfb43486a11cf076b72dfcfa2b1d3',
      },
      {
        midi: 69,
        path: 'samples/flute/A4.mp3',
        bytes: 193466,
        sha256:
          '615376784bd2a716baa8c7b1c57a3d55048a62cf89b313ed005d85da06a1d918',
      },
      {
        midi: 72,
        path: 'samples/flute/C5.mp3',
        bytes: 183450,
        sha256:
          '1b6ec4d5bf2caeca80da4c53f6d9f09eb3a49e8de04588965c55ca8f00ff296d',
      },
      {
        midi: 76,
        path: 'samples/flute/E5.mp3',
        bytes: 195970,
        sha256:
          '2d024d4cd56412bcb8cc3ecbce0736b63c9ba1d77de2e9601ba4efeda559a157',
      },
      {
        midi: 81,
        path: 'samples/flute/A5.mp3',
        bytes: 177190,
        sha256:
          '0735eccfb744176f253d1f715f7a70cf045694cce1da99d934e52a3a3544f968',
      },
      {
        midi: 84,
        path: 'samples/flute/C6.mp3',
        bytes: 176564,
        sha256:
          '535d1fbfaddbdb7f91c415708470f0860669c08733823212e81e98909afc9a64',
      },
      {
        midi: 88,
        path: 'samples/flute/E6.mp3',
        bytes: 145264,
        sha256:
          '1074929c56bcd342cd0678390c02db730a924c5b42feae2921cb08f432768e53',
      },
      {
        midi: 93,
        path: 'samples/flute/A6.mp3',
        bytes: 133370,
        sha256:
          '1d67a54c3a8e8d28e21194cec6cbcbf1af60ec226f568b11723057b08abfd2c8',
      },
      {
        midi: 96,
        path: 'samples/flute/C7.mp3',
        bytes: 115842,
        sha256:
          '3f19353492d8c293b5e3f6f21c7773355565bb2056a1300b28b33d5e990e8962',
      },
    ],
  },
  'baroque-recorder': {
    from: 'https://raw.githubusercontent.com/sgossner/VCSL/7f9e4b50cf48d03092cbcb8091c77bc67cd81409/',
    files: [
      {
        midi: 65,
        path: 'Aerophones/Edge-blown Aerophones/Baroque Alto Recorder/Sustain/AltRecorder_Sus_F3_rr1_Main.wav',
        frames: [1755, 88155],
        bytes: 3254828,
        sha256:
          '9cbe89054b204a78d353b3c05495d79ab5e0273a023abe005aad49b38133b085',
      },
      {
        midi: 68,
        path: 'Aerophones/Edge-blown Aerophones/Baroque Alto Recorder/Sustain/AltRecorder_Sus_G#3_rr1_Main.wav',
        frames: [901, 87301],
        bytes: 2466568,
        sha256:
          '9132b4c5b8bc6d8ce8cdc85b93f4a8bbf5e8a27676b4ecea7028a91751ba0310',
      },
      {
        midi: 70,
        path: 'Aerophones/Edge-blown Aerophones/Baroque Alto Recorder/Sustain/AltRecorder_Sus_A#3_rr1_Main.wav',
        frames: [547, 86947],
        bytes: 3003932,
        sha256:
          '3ef10396bb7e921891ce1a3e72c33ff2115a1357aa89fd407385bd571041ebd3',
      },
      {
        midi: 72,
        path: 'Aerophones/Edge-blown Aerophones/Baroque Soprano Recorder/Sustain/SopRecorder_Sus_C4_rr1_Main.wav',
        frames: [994, 87394],
        bytes: 1992312,
        sha256:
          'c46e47925b2551f5c4c4572fd9a789b483902f21a6162e9dd8868b10cf56bf9e',
      },
      {
        midi: 74,
        path: 'Aerophones/Edge-blown Aerophones/Baroque Soprano Recorder/Sustain/SopRecorder_Sus_D4_rr1_Main.wav',
        frames: [270, 86670],
        bytes: 2696024,
        sha256:
          '321ecc1920a1e7e2621110127ffba001c8fa9ff0946a8d28a73db350271bdc90',
      },
      {
        midi: 76,
        path: 'Aerophones/Edge-blown Aerophones/Baroque Soprano Recorder/Sustain/SopRecorder_Sus_E4_rr1_Main.wav',
        frames: [210, 86610],
        bytes: 2616636,
        sha256:
          'f87c85b53b30a52fa3036e56ab40518075638e426571b422d55854a9dbe0ba15',
      },
      {
        midi: 78,
        path: 'Aerophones/Edge-blown Aerophones/Baroque Soprano Recorder/Sustain/SopRecorder_Sus_F#4_rr1_Main.wav',
        frames: [17, 86417],
        bytes: 2254524,
        sha256:
          '468f394362746c4af2842eddec6453594384653ebc819ee8f0f718942336117a',
      },
      {
        midi: 80,
        path: 'Aerophones/Edge-blown Aerophones/Baroque Soprano Recorder/Sustain/SopRecorder_Sus_G#4_rr1_Main.wav',
        frames: [169, 86569],
        bytes: 1727644,
        sha256:
          '0bee2dfd3f26ebd148bcc70ccff1038f33f36809631b1feb06e8451f2b5dd0d7',
      },
      {
        midi: 82,
        path: 'Aerophones/Edge-blown Aerophones/Baroque Soprano Recorder/Sustain/SopRecorder_Sus_A#4_rr1_Main.wav',
        frames: [224, 86624],
        bytes: 2148688,
        sha256:
          '907a663f8a614644f28779685086ec004e76eaba8e617e57b501e2c1d44c0b8c',
      },
      {
        midi: 84,
        path: 'Aerophones/Edge-blown Aerophones/Baroque Soprano Recorder/Sustain/SopRecorder_Sus_C5_rr1_Main.wav',
        frames: [0, 86400],
        bytes: 2031908,
        sha256:
          '64cc9153c32277171b0a699cc7376c7220b8744b6d18a149e250af767b6b7866',
      },
      {
        midi: 86,
        path: 'Aerophones/Edge-blown Aerophones/Baroque Soprano Recorder/Sustain/SopRecorder_Sus_D5_rr1_Main.wav',
        frames: [0, 86400],
        bytes: 2393280,
        sha256:
          '8cf755de8f1030bac07e0070e8a94022a3ffc58dfcac5fa3cceab74437c7b45c',
      },
      {
        midi: 91,
        path: 'Aerophones/Edge-blown Aerophones/Baroque Soprano Recorder/Sustain/SopRecorder_Sus_G5_rr1_Main.wav',
        frames: [374, 86774],
        bytes: 2469240,
        sha256:
          'f955e4cf5f26e6e8463e1867dc50fe17842f515a7ab124e5611ad3f66c984820',
      },
    ],
  },
}
