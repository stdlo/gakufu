"""Prints the jobs MuseScore's -j option takes, one for each file.

python musescore_jobs.py FOLDER FILE...
python musescore_jobs.py beside FILE...

The first saves each file as an .mscz in the folder, and the second exports
each as an .mxl beside itself.
"""

import json
import sys
from pathlib import Path

into, *files = sys.argv[1:]
print(
    json.dumps(
        [
            {
                "in": str(file),
                "out": str(
                    file.with_suffix(".mxl")
                    if into == "beside"
                    else Path(into) / f"{file.stem}.mscz"
                ),
            }
            for file in map(Path, files)
        ]
    )
)
