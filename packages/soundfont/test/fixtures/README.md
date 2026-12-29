# Soundfont fixtures

Two small soundfonts for testing, made by `make.ts` in this folder and by nothing else: no recording of anyone's is in them, and they are under Gakufu's own licence.

- `tones.sf2` holds four short tones, and fourteen presets that play them: “Reed”, which goes round while a key is held and is brighter when it is struck hard, “Pluck”, which is played once, and twelve more of the first at other pitches.
- `tones.sf3` holds the same with each tone made into Ogg Vorbis, as MuseScore makes an `.sf3`.

`node packages/soundfont/test/fixtures/make.ts` writes them again, byte for byte. It needs `ffmpeg` with `libvorbis` on the path; the tests need neither.
