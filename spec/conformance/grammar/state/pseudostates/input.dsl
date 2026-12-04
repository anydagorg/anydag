[*] --> idle
state idle "Idle"
state busy "Busy"
idle --> busy "start"
busy --> [*] "done"
