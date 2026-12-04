participant a "A"
participant b "B"
a ->> b : "call"
b -->> a : "return"
a -) b : "fire and forget"
alt "ok"
  a ->> b : "yes"
else "not ok"
  a ->> b : "no"
end
loop "every second"
  a ->> b : "ping"
end
note over a, b : "both"
