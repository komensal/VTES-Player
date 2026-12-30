# The Grandest Trick [100849] — a vampire treated as a mortal ally

Printed: "Only usable when an action is announced. Vampires cannot block this
minion. This acting vampire is treated as a mortal ally for the duration of the
action (cannot spend or burn blood, cannot use Disciplines, will burn if
reduced to 0 life, etc.). This vampire's blood represents his or her life while
he or she is an ally. Only usable on an action that doesn't cost blood or
require a vampire, clan or Discipline." Cost 2 blood, Kiasyd.

## The change of kind

`TreatedAsAlly` flips `MinionState.kind` to `"ally"`, so every rule that asks
the kind (damage burns life, no torpor, burned at 0, block filters, card
targets) answers for an ally without per-card work. It also empties
`disciplines` (flight is not one and stays) and remembers them in
`MinionState.asAlly`. `AsAllyEnded` puts both back.

Clan, sect, title and capacity stay on the minion — sweeps that burn cards on a
clan or sect change must not fire — but `meetsOwnRequirements` reads them as
empty while `asAlly` is set. Discipline grants from attached cards are ignored;
"as though he has the basic level" permissions still count [LSJ 20070301]
(`asIfDisciplinesThisAction`, Mata Hari's impersonation).

## When it ends

The action's combat can outlive the action frame (a rush fights after
resolution), so the end is read in `settle`: no action frame with that id and no
combat frame left. It runs after the sweep that burns allies at 0 life. A
vampire burned while an ally is filed in the ash heap as a vampire.

## "An action that doesn't cost blood or require a vampire, clan or Discipline"

The `actionOpenToAlly` usable rule:

- built-in actions: bleed and equip-from-a-minion only (hunt, leave torpor,
  rescue, diablerize and political actions are vampire actions or cost blood);
- an action card: no blood cost, and its own requirements and mode are met by
  the ally version of the actor (`CardHandler.openToAlly`);
- an action granted by a card in play: no blood cost, no clan in
  `grantRequires`, and the granting card still offers it to the ally version of
  the actor (the grant is re-enumerated against a probe).

## Not covered here

Ian Forestal's own printed Discipline ability is not implemented yet (its own
item); ruling 7647 is exercised through the shared "as if" mechanisms.
