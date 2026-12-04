start s
fork f
action a "Pack"
action b "Bill"
join j
end e
s --> f
f --> a & b
a & b --> j
j --> e
