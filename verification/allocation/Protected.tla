------------------------------ MODULE Protected ------------------------------
EXTENDS Common

\* Atomic check-and-commit. Abstracts the event-row lock held across the
\* availability read and the insert-or-refusal. See ASSUMPTIONS.md.

VARIABLES committedTotal, outcome, contributed, timesSettled

vars == <<committedTotal, outcome, contributed, timesSettled>>

Init ==
  /\ committedTotal = 0
  /\ outcome = [r \in Requests |-> "pending"]
  /\ contributed = [r \in Requests |-> 0]
  /\ timesSettled = [r \in Requests |-> 0]

Allocate(r) ==
  /\ outcome[r] = "pending"
  /\ timesSettled' = [timesSettled EXCEPT ![r] = timesSettled[r] + 1]
  /\ IF committedTotal + Quantity[r] <= Capacity
     THEN /\ committedTotal' = committedTotal + Quantity[r]
          /\ outcome' = [outcome EXCEPT ![r] = "committed"]
          /\ contributed' = [contributed EXCEPT ![r] = Quantity[r]]
     ELSE /\ UNCHANGED committedTotal
          /\ outcome' = [outcome EXCEPT ![r] = "refused"]
          /\ UNCHANGED contributed

Next == \E r \in Requests : Allocate(r)

InvCapacity == InvCapacityOf(committedTotal)
InvNonnegative == InvNonnegativeOf(committedTotal)
InvAtMostOnce == InvAtMostOnceOf(timesSettled, outcome)
InvFullQuantity == InvFullQuantityOf(contributed, outcome)
InvRefusalContributesZero == InvRefusalContributesZeroOf(contributed, outcome)
InvReconcile == InvReconcileOf(committedTotal, contributed)

NotWitnessCommitTwo == outcome["r3"] # "committed"
NotWitnessBothOnes == (outcome["r1"] # "committed") \/ (outcome["r2"] # "committed")
NotWitnessRefusal ==
  \/ outcome["r3"] # "refused"
  \/ outcome["r1"] # "committed"
  \/ outcome["r2"] # "committed"

====
