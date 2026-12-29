"""Stands in for the onnxruntime package where homr runs in a web page.

homr asks onnxruntime to run its models. In a page the models run under ONNX
Runtime Web, on the JavaScript side, and this module passes homr's calls
there: only the calls homr makes. A tensor a model gives stays on that side
until Python asks for its numbers, so the decoder's cache, 32 tensors a step,
never crosses.
"""

import numpy as np
from js import Object
from pyodide.ffi import run_sync, to_js

# The page's side, which the page registers before homr is imported.
import page_models


def _tensor(array):
    array = np.ascontiguousarray(array)
    return page_models.tensor(str(array.dtype), to_js(array.reshape(-1)), to_js(list(array.shape)))


class OrtValue:
    def __init__(self, tensor):
        self.tensor = tensor

    @staticmethod
    def ortvalue_from_numpy(array, device_type="cpu", device_id=0):
        return OrtValue(_tensor(array))

    def numpy(self):
        return np.asarray(self.tensor.data.to_py()).reshape(self.tensor.dims.to_py())


class IOBinding:
    def __init__(self):
        self.inputs = {}
        self.outputs = {}

    def bind_cpu_input(self, name, array):
        self.inputs[name] = _tensor(array)

    def bind_ortvalue_input(self, name, value):
        self.inputs[name] = value.tensor

    def bind_output(self, name, device_type="cpu", device_id=0):
        self.outputs[name] = None

    def get_outputs(self):
        return list(self.outputs.values())


class InferenceSession:
    def __init__(self, path, providers=None, **options):
        self.session = run_sync(page_models.open(path))

    def _run(self, names, tensors):
        feeds = to_js(tensors, dict_converter=Object.fromEntries)
        return run_sync(page_models.run(self.session, feeds, to_js(names)))

    def run(self, output_names, feeds):
        tensors = {name: _tensor(array) for name, array in feeds.items()}
        return [OrtValue(tensor).numpy() for tensor in self._run(output_names, tensors)]

    def io_binding(self):
        return IOBinding()

    def run_with_iobinding(self, iobinding):
        names = list(iobinding.outputs)
        for name, tensor in zip(names, self._run(names, iobinding.inputs), strict=True):
            iobinding.outputs[name] = OrtValue(tensor)

    def get_providers(self):
        return get_available_providers()


def get_available_providers():
    return ["CPUExecutionProvider"]


def set_default_logger_severity(severity):
    pass
