"""Reads pages of printed music with homr, for the web page that runs it.

The page writes a picture of each page of music into this file system, asks
for it to be read, and in the end takes the score of all of them as MusicXML.
homr's own steps are used for one picture, and for joining pages.
"""

import os
import sys
import types
import xml.etree.ElementTree as ET


def _stand_in(name, **contents):
    module = types.ModuleType(name)
    module.__dict__.update(contents)
    sys.modules[name] = module


# homr imports these where it starts, for what a page never asks of it:
# reading a title, opening a PDF, and downloading its models.
_stand_in("rapidocr", RapidOCR=object)
_stand_in("rapidocr.utils")
_stand_in("rapidocr.utils.output", RapidOCROutput=object)
_stand_in("pypdfium2")
_stand_in("requests")

from homr import number_recognition, staff_relations  # noqa: E402
from homr.main import NoStaffDetectedError, ProcessingConfig, process_image  # noqa: E402
from homr.music_xml_generator import XmlGeneratorArguments, last_time_signatures  # noqa: E402
from homr.relieur import process_concat  # noqa: E402
from homr.segmentation.config import segnet_path_onnx  # noqa: E402
from homr.transformer.configs import default_config  # noqa: E402

# The models stay on the page's side, which is given the path of each when
# homr opens it. homr reads no number where the file of that model is
# missing, so each has an empty file where homr looks for it.
MODEL_PATHS = [
    segnet_path_onnx,
    default_config.filepaths.encoder_path,
    default_config.filepaths.decoder_path,
    staff_relations.model_path,
    staff_relations.horizontal_model_path,
    number_recognition.model_path,
]
for path in MODEL_PATHS:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "a").close()

# The processor, the models' own precision, and no title, which homr reads
# with a second set of models.
CONFIG = ProcessingConfig(
    enable_debug=False,
    enable_cache=False,
    write_staff_positions=False,
    read_staff_positions=False,
    selected_staff=-1,
    transformer_use_gpu=False,
    segnet_use_gpu=False,
    coreml_encoder=False,
    title_detection=False,
)

# The score of each page read so far, as the file homr wrote.
scores: list[str] = []


def read_page(image_path: str) -> str | None:
    """
    Reads one page. Gives what homr says of it beside its score, as JSON: where
    its staves and bar lines are, and for each measure its notes with how sure
    the model was of each. None when the page has no music.
    """
    # A page goes on in the time signature the page before it ended in.
    times = last_time_signatures(ET.parse(scores[-1]).getroot()) if scores else None
    try:
        scores.append(process_image(image_path, CONFIG, XmlGeneratorArguments(), times))
    except NoStaffDetectedError:
        return None
    finally:
        os.remove(image_path)
        # homr draws what it found over the page, which nothing here shows.
        teaser = os.path.splitext(image_path)[0] + "_teaser.png"
        if os.path.exists(teaser):
            os.remove(teaser)
    reading_path = os.path.splitext(image_path)[0] + "_reading.json"
    with open(reading_path, encoding="utf-8") as file:
        reading = file.read()
    os.remove(reading_path)
    return reading


def score() -> str:
    """The pages read, joined into one score."""
    if len(scores) == 1:
        with open(scores[0], encoding="utf-8") as file:
            return file.read()
    joined, _, _ = process_concat(scores)
    return ET.tostring(joined, encoding="unicode", xml_declaration=True)
