# The files of homr that Gakufu changed

[homr](https://github.com/liebharc/homr) reads printed music from a picture of a page. Gakufu runs homr 1.0.0 in the browser, as its makers published it but for the eight files here, which stand in the place of the same files of homr's package. They are homr's, under its licence, the GNU Affero General Public License version 3 in `LICENSE`, with the permission for apps in `LICENSE_EXCEPTION.md`. They are not under the licence of the rest of this repository.

homr 1.0.0 writes MusicXML and nothing about how sure it was or where each measure is on the page. Six of the changes make it say both, in a file `<picture>_reading.json` beside the MusicXML of each page:

- `homr/transformer/vocabulary.py`: a symbol has a `probability`.
- `homr/transformer/decoder_inference.py`: each symbol the model reads is given the probability the model gave it, the lowest of those of its rhythm, its pitch, and its accidental.
- `homr/music_xml/model.py`: a note has a `probability`.
- `homr/music_xml/builder.py`: a note takes the probability of the symbol it is made from.
- `homr/music_xml_generator.py`: `generate_xml` can fill a list with what it wrote as each measure: whether a system starts with it, and for each of its notes and rests its part, its staff, when it starts in the measure, where it is on the picture, and its probability.
- `homr/main.py`: `process_image` writes that list to the file, with the box of every staff of every system, the distance between two of its lines, and the x of its bar lines, in the pixels of the picture it was given.

The others make it take less memory, which a phone's browser has little of, and change nothing of what it reads:

- `homr/main.py`: the patches of a page go through the model that finds staves one at a time, not eight, and `process_image` can be given what `detect_staffs_in_image` found earlier, so that the staves of every page are found before the models that read them are opened.
- `homr/segmentation/inference_segnet.py`: the patches of a page, and what the model says of each, are kept as bytes, not as numbers of four and eight bytes.
- `homr/autocrop.py`: the colours of a photo are compared some rows at a time, not all at once.

`changes.diff` is the same as a diff from homr's tag `v1.0.0`. Nothing else of homr is changed: the rest is the file `homr-1.0.0-py3-none-any.whl` that the app serves, which is homr's own package and its source.

When a file here changes, write `changes.diff` again from a clone of homr at `v1.0.0` with these files copied over its own: `git diff --ignore-cr-at-eol v1.0.0 | tr -d '\r' > changes.diff`. homr's own `autocrop.py` ends its lines as Windows does, and the one here doesn't.
