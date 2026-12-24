# Final Loosening (100730) — design note (v0.17.18)

Three single-discipline modes, each with its own `variant` so the option id names the mode.

- **[aus]** `replaceActorBloodGain` — as announced only (no block attempt), the acting vampire must
  "would gain 1+ blood": a hunt that pays (not `huntGainsNoBlood`, no disease counter, hunter not full)
  or an action card whose mode prints `actionGainBlood` / `actionHunt` (`handler.actingGainsBlood`).
  Playing it sets `ActionFrame.bloodGainSwap`. `VtesEngine.emit` swallows every `BloodGained` of the
  acting minion in that frame and makes ONE exchange: actor +N, reactor +N (same place as The Eldest
  Command Undeath). Excess over capacity drains as usual.
- **[dem]** `modifyVotes 4` with `notWhenAutoPassing`. "Political action" is enforced by the engine's
  `notInBloodHunt` (no reactions in a blood hunt, p. 35) — tested, not duplicated.
- **[for]** `failActionDamageActingAlly` — acting minion is an ally, as announced only [ANK 20260316]
  [LSJ 20041022], reactor unlocked; locks the reactor, fails the action, 1 environmental damage to the ally.
