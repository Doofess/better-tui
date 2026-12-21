// usage: python -I -S <lead plugin>/scripts/machine_lock.py node lock-hold.mjs livecheck-<token>
//
// Holds this PC's machine-wide lock for a capture's Terminal settings edit: capture.ps1 runs it under the installed
// lead plugin's machine_lock.py, so it prints "held" only once the lock is the capture's, then waits for its input to
// end. capture.ps1 closes that input once its edit is done, and it ends with capture.ps1's own process, a crash
// included, so the lock never outlives the capture. The token names the capture to a caller waiting.
process.stdout.write("held\n");
process.stdin.resume();
process.stdin.on("end", () => process.exit(0));
process.stdin.on("error", () => process.exit(0));
