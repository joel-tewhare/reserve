---------------------------- MODULE Uncoordinated ----------------------------
EXTENDS Common

\* A request may record availability and later commit from that snapshot.
\* This is a contrast model, not a description of Reserve's allocator.
\* InvCapacity is expected to fail. The other safety invariants are not.

VARIABLES committedTotal, outcome, contributed, timesSettled, snapshot

vars == <<committedTotal, outcome, contributed, timesSettled, snapshot>>

Init ==
  /\ committedTotal = 0
  /\ outcome = [r \in Requests |-> "pending"]
  /\ contributed = [r \in Requests |-> 0]
  /\ timesSettled = [r \in Requests |-> 0]
  /\ snapshot = [r \in Requests |-> -1]

Observe(r) ==
  /\ outcome[r] = "pending"
  /\ snapshot' = [snapshot EXCEPT ![r] = Capacity - committedTotal]
  /\ outcome' = [outcome EXCEPT ![r] = "observed"]
  /\ UNCHANGED <<committedTotal, contributed, timesSettled>>

Decide(r) ==
  /\ outcome[r] = "observed"
  /\ timesSettled' = [timesSettled EXCEPT ![r] = timesSettled[r] + 1]
  /\ UNCHANGED snapshot
  /\ IF snapshot[r] >= Quantity[r]
     THEN /\ committedTotal' = committedTotal + Quantity[r]
          /\ outcome' = [outcome EXCEPT ![r] = "committed"]
          /\ contributed' = [contributed EXCEPT ![r] = Quantity[r]]
     ELSE /\ UNCHANGED committedTotal
          /\ outcome' = [outcome EXCEPT ![r] = "refused"]
          /\ UNCHANGED contributed

Next == \E r \in Requests : Observe(r) \/ Decide(r)

InvCapacity == InvCapacityOf(committedTotal)
InvNonnegative == InvNonnegativeOf(committedTotal)
InvAtMostOnce == InvAtMostOnceOf(timesSettled, outcome)
InvFullQuantity == InvFullQuantityOf(contributed, outcome)
InvRefusalContributesZero == InvRefusalContributesZeroOf(contributed, outcome)
InvReconcile == InvReconcileOf(committedTotal, contributed)

====
