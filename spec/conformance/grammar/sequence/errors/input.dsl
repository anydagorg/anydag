participant a "A"
a ->> ghost : "hello"
deactivate a
opt "maybe"
  a ->> a : "self"
