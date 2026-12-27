# MuseScore fixtures

MuseScore files, each beside the MusicXML that MuseScore 4.7.7 exports from it under the same name. `packages/core/test/musescore-fixtures.test.ts` imports both and compares the two scores: every difference is listed there with its reason.

- `version-3/` and `version-4/` were saved by MuseScore 3.6.2 and 4.7.7. They are the scores of `../musicxml`, those of `../expected/suite` (version 4 only, and without `23a-Tuplets`, on which MuseScore crashes), and scores from `tools/verify/musescore_scores.py` of what no MusicXML file brings into MuseScore. Each score keeps the licence it has there.
- `downloaded/` holds files as people saved them, from the [OpenScore Lieder Corpus](https://github.com/OpenScore/Lieder) at commit `38c5db51`, under CC0-1.0. Each is as downloaded, under a shorter name.

`tools/verify/musescore.sh` makes everything again but the files as downloaded; its first lines say what it needs.

| File | Piece | Composer | Saved by | Source, under `scores/` |
|---|---|---|---|---|
| `hensel-bitte.mscx` | Bitte, Op. 7 no. 5 | Fanny Hensel | MuseScore 3.2.3 | `Hensel,_Fanny/6_Lieder,_Op.7/5_Bitte/lc5987963.mscx` |
| `zumsteeg-sehnsucht.mscx` | Sehnsucht der Liebe | Emilie Zumsteeg | MuseScore 3.5.0 | `Zumsteeg,_Emilie/5_Lieder/5_Sehnsucht_der_Liebe/lc6163298.mscx` |
| `puget-adieu-cousine.mscx` | Adieu, cousine | Loïsa Puget | MuseScore 3.6.1 | `Puget,_Loïsa/_/Adieu,_cousine/lc6666995.mscx` |
| `quilter-prelude.mscz` | To Julia, Op. 8, Prelude | Roger Quilter | MuseScore 4.6.3 | `Quilter,_Roger/To_Julia,_Op.8/1_Prelude/lc29093051.mscz` |
| `quilter-interlude.mscz` | To Julia, Op. 8, Interlude | Roger Quilter | MuseScore 4.6.3 | `Quilter,_Roger/To_Julia,_Op.8/7_Interlude/lc29093213.mscz` |
| `arne-family-quarrel.mscz` | The Family Quarrel | Thomas Arne | MuseScore 4.6.3 | `Arne,_Thomas/_/The_Family_Quarrel/lc28971056.mscz` |
| `arne-weeders.mscz` | The Weeders | Thomas Arne | MuseScore 4.6.3 | `Arne,_Thomas/_/The_Weeders/lc29161304.mscz` |
| `holmes-princesse.mscz` | La princesse sans cœur | Augusta Holmès | MuseScore 4.6.2 | `Holmès,_Augusta_Mary_Anne/20_Mélodies/16_La_princesse_sans_cœur/lc5986322.mscz` |
