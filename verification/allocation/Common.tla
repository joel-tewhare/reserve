---- MODULE Common ----
EXTENDS Integers

\* One finite configuration. Not a proof for every capacity.
Capacity == 2
Requests == {"r1", "r2", "r3"}
Quantity == [r \in Requests |-> CASE r = "r1" -> 1 [] r = "r2" -> 1 [] r = "r3" -> 2]

SumContributed(contributed) ==
  contributed["r1"] + contributed["r2"] + contributed["r3"]

InvCapacityOf(committedTotal) == committedTotal <= Capacity

InvNonnegativeOf(committedTotal) == committedTotal >= 0

InvPositiveQuantities == \A r \in Requests : Quantity[r] >= 1

InvAtMostOnceOf(timesSettled, outcome) ==
  \A r \in Requests :
    /\ timesSettled[r] \in {0, 1}
    /\ (timesSettled[r] = 1) <=> (outcome[r] \in {"committed", "refused"})

InvFullQuantityOf(contributed, outcome) ==
  \A r \in Requests :
    /\ contributed[r] \in {0, Quantity[r]}
    /\ (outcome[r] = "committed") => (contributed[r] = Quantity[r])

InvRefusalContributesZeroOf(contributed, outcome) ==
  \A r \in Requests : (outcome[r] = "refused") => (contributed[r] = 0)

InvReconcileOf(committedTotal, contributed) ==
  committedTotal = SumContributed(contributed)

====
