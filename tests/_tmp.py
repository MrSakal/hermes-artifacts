"""Every temporary file and folder a test run makes (the tests', the stores', node's and Chrome's) goes in one
folder of the run's own, removed when the run ends. A run that was killed (a timeout) cannot remove its folder:
the next run removes the folders of runs whose process is gone. Imported first by every test module that makes
temporary files; importing it again does nothing."""

import atexit
import os
import shutil
import tempfile
from pathlib import Path

PREFIX = "ha-testrun-"


def _running(pid: int) -> bool:
    if os.name == "nt":  # os.kill(pid, 0) would send Ctrl+C on Windows
        import ctypes
        kernel = ctypes.windll.kernel32
        handle = kernel.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
        if not handle:
            return False
        code = ctypes.c_ulong()
        kernel.GetExitCodeProcess(handle, ctypes.byref(code))
        kernel.CloseHandle(handle)
        return code.value == 259  # STILL_ACTIVE
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def _remove_abandoned(base: Path) -> None:
    for folder in base.glob(PREFIX + "*"):
        pid = folder.name[len(PREFIX):].split("-")[0]
        if pid.isdigit() and int(pid) != os.getpid() and not _running(int(pid)):
            shutil.rmtree(folder, ignore_errors=True)


if not Path(tempfile.gettempdir()).name.startswith(PREFIX):  # not yet set (in this process or a parent run)
    _base = Path(tempfile.gettempdir())
    _remove_abandoned(_base)
    RUN_DIR = tempfile.mkdtemp(prefix=f"{PREFIX}{os.getpid()}-", dir=_base)
    tempfile.tempdir = RUN_DIR
    for _name in ("TMP", "TEMP", "TMPDIR"):  # child processes (node, Chrome, a second Python) use it too
        os.environ[_name] = RUN_DIR
    # Never the user's own Hermes: without these the store falls back to the live data folder.
    os.environ["HERMES_HOME"] = os.path.join(RUN_DIR, "hermes-home")
    os.environ["HERMES_ARTIFACTS_DIR"] = os.path.join(RUN_DIR, "artifacts")
    atexit.register(shutil.rmtree, RUN_DIR, True)
