"""Reads pages of printed music with homr, for the web page that runs it.

The page writes a picture of each page of music into this file system, asks
for the staves of all of them to be found and then for each to be read, and
takes the score of the pages of each piece as MusicXML once they are read.
homr's own steps are used for one picture, and for joining pages.
"""

import os
import shutil
import sys
import types
import xml.etree.ElementTree as ET
from collections import deque

import cv2

# Loaded, OpenCV needs none of its files, 37 MB of this file system, which the
# page has in memory.
shutil.rmtree(os.path.dirname(cv2.__file__))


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
from homr.main import (  # noqa: E402
    NoStaffDetectedError,
    ProcessingConfig,
    detect_staffs_in_image,
    process_image,
)
from homr.music_xml_generator import XmlGeneratorArguments, last_time_signatures  # noqa: E402
from homr.relieur import process_concat  # noqa: E402
from homr.segmentation import inference_segnet  # noqa: E402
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

# The pages whose staves are found and which are still to be read: the path of
# each with what homr found.
found = deque()

# The score of each page of the piece that is being read, as the file homr wrote.
scores: list[str] = []


def find_staves(image_path: str) -> bool:
    """
    Finds the staves of a page, the first of the two steps of reading it, and says
    whether it has any. Every page is taken through this step before the first is
    read: it needs one large model and the next step the others, and a phone has
    no room for all of them.
    """
    try:
        staves, image, debug, *rest = detect_staffs_in_image(image_path, CONFIG)
    except NoStaffDetectedError:
        return False
    finally:
        os.remove(image_path)
    # A page waits as a PNG, a small part of its size. Its colours are only for
    # the picture homr draws of what it found, which nothing here shows.
    debug.original_image = None
    found.append((image_path, staves, cv2.imencode(".png", image)[1], debug, rest))
    return True


def staves_found() -> None:
    """Closes the model that finds staves, once every page has been through it."""
    inference_segnet._segnet_inference = None


def read_page() -> str:
    """
    Reads the next page that has staves. Gives what homr says of it beside its
    score, as JSON: where its staves and bar lines are, and for each measure its
    notes with how sure the model was of each.
    """
    image_path, staves, png, debug, rest = found.popleft()
    image = debug.original_image = cv2.imdecode(png, cv2.IMREAD_GRAYSCALE)
    # A page goes on in the time signature the page before it ended in.
    times = last_time_signatures(ET.parse(scores[-1]).getroot()) if scores else None
    detected = (staves, image, debug, *rest)
    scores.append(process_image(image_path, CONFIG, XmlGeneratorArguments(), times, detected))
    os.remove(os.path.splitext(image_path)[0] + "_teaser.png")
    reading_path = os.path.splitext(image_path)[0] + "_reading.json"
    with open(reading_path, encoding="utf-8") as file:
        reading = file.read()
    os.remove(reading_path)
    return reading


def take_score(one_staff_part: str | None) -> str:
    """
    The pages read since the last one taken, joined into one score. homr calls every
    part of one staff a voice, whatever plays it: it is named one_staff_part instead,
    where whoever asked for the reading has said what does.
    """
    joined = ET.parse(scores[0]).getroot() if len(scores) == 1 else process_concat(scores)[0]
    for path in scores:
        os.remove(path)
    scores.clear()
    if one_staff_part:
        for named in joined.iter():
            if named.tag in ("part-name", "instrument-name") and named.text == "Voice":
                named.text = one_staff_part
    return ET.tostring(joined, encoding="unicode", xml_declaration=True)
