"""Stands in for the onnxruntime package where homr runs in a web page.

homr asks onnxruntime to run its models. In a page the models run under ONNX
Runtime Web, on the JavaScript side, and this module passes homr's calls
there: only the calls homr makes. A tensor a model gives stays on that side
until Python asks for its numbers, so the decoder's cache, 32 tensors a step,
never crosses. It is freed there as soon as nothing in Python holds it.
"""

import numpy as np
from js import Map
from pyodide.ffi import to_js

# The page's side, which the page registers before homr is imported.
import page_models


class OrtValue:
    def __init__(self, tensor):
        self.tensor = tensor

    def __del__(self):
        self.tensor.free()

    @staticmethod
    def ortvalue_from_numpy(array, device_type="cpu", device_id=0):
        array = np.ascontiguousarray(array)
        tensor = page_models.tensor(str(array.dtype), to_js(list(array.shape)))
        value = OrtValue(tensor)
        tensor.numbers.assign(array.reshape(-1))
        return value

    def numpy(self):
        array = np.empty(self.tensor.dims.to_py(), dtype=self.tensor.kind)
        self.tensor.numbers.assign_to(array.reshape(-1))
        return array


class IOBinding:
    """
    What one run is given and gives. homr binds everything again for the next
    run, so nothing is kept here past its use: the decoder's last cache would
    stand in the way of the encoder's run for the next staff.
    """

    def __init__(self):
        self.inputs = {}
        self.outputs = {}

    def bind_cpu_input(self, name, array):
        self.inputs[name] = OrtValue.ortvalue_from_numpy(array)

    def bind_ortvalue_input(self, name, value):
        self.inputs[name] = value

    def bind_output(self, name, device_type="cpu", device_id=0):
        self.outputs[name] = None

    def get_outputs(self):
        outputs, self.outputs = self.outputs, {}
        return list(outputs.values())


class InferenceSession:
    def __init__(self, path, providers=None, **options):
        self.session = page_models.open(path)

    def __del__(self):
        self.session.close()

    def _run(self, names, values):
        tensors = to_js(
            {name: value.tensor for name, value in values.items()}, dict_converter=Map.new
        )
        return [OrtValue(tensor) for tensor in page_models.run(self.session, tensors, to_js(names))]

    def run(self, output_names, feeds):
        values = {name: OrtValue.ortvalue_from_numpy(array) for name, array in feeds.items()}
        return [value.numpy() for value in self._run(output_names, values)]

    def io_binding(self):
        return IOBinding()

    def run_with_iobinding(self, iobinding):
        inputs, iobinding.inputs = iobinding.inputs, {}
        names = list(iobinding.outputs)
        iobinding.outputs = dict(zip(names, self._run(names, inputs), strict=True))

    def get_providers(self):
        return get_available_providers()


def get_available_providers():
    return ["CPUExecutionProvider"]


def set_default_logger_severity(severity):
    pass
