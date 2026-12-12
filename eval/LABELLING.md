# Labelling guide for the held-out set (v4)

Label every report from its text and this guide only. Don't run the model, and don't open any
results file, until every label is saved. Then run the model once, and don't change labels after.

## asap

asap and "as soon as possible" are CRITICAL. The prompt matches this.

## Categories

- **MEDICINE:** medicines, insulin, antibiotics, painkillers, fever medicine, oxygen, vaccines,
  ORS, first aid kits, medical kits, dialysis supplies, and medical staff such as nurses and doctors.
- **WATER:** drinking water, water bottles, water tanks, water tankers, purification tablets and
  units, water pallets.
- **FOOD:** cooked meals, meal packets, meals, rice, dal, biscuits, bread, milk powder, baby
  formula, cans of food, dry rations, food parcels.
- **SHELTER:** tents, tarpaulins, tarps, cots, beds, mats, mosquito nets, shelter for families.
- **CLOTHING:** clothes, blankets, bedsheets, sleeping bags, jackets, raincoats.
- **EQUIPMENT:** physical items and tools: generators, generator fuel, pumps, desks, wheelchairs,
  stretchers, torches, flashlights, batteries, lamps, chainsaws, helmets, jerry cans, buckets,
  water containers, drums, ambulances.
- **OTHER:** any help that is not one of the above. This includes services such as transport or
  evacuation of people, cleaning toilets or sanitation, rescue, and hygiene items such as soap
  and sanitary kits.
- **null:** only if the report asks for no help, supply or service at all. A report that only
  describes a blocked road, or says volunteers are waiting, is null.

## Timing words

- **CRITICAL:** immediately, right now, now, emergency, critical, asap, as soon as possible,
  life-threatening, dying, trapped, struggling to breathe.
- **HIGH:** urgent, urgently, today, tonight, tomorrow, soon, shortly, badly, running out,
  running low, getting worse, can't wait, or a problem that has been going on since earlier
  today or yesterday.
- **MEDIUM:** medium priority, this week, within a week, over the next few days, sometime,
  or within a stated window.
- **LOW:** not urgent, no rush, low priority, when possible, when you can, whenever, flexible,
  for now, next week.
- **null:** no timing or priority words at all. "Bad", "overflowing" and "died" are not timing
  words, so they don't set an urgency on their own.

If a report has a negative phrase such as "not urgent" and an urgent word, the negative phrase wins.

## Quantity

The number of items, people, families or units the report asks for, taken from the number beside
it. Convert number words to digits. Use a corrected number if the report corrects itself. Use null
if no number is given for the need, or if the number is a headcount rather than a need.

## Zone

Zone-A, Zone-B or Zone-C, as written. null if no zone is named, or the zone is not one of these three.

## Several items in one report

Label the main item: the one the report most clearly asks for. Note the rest in a notes file
beside the label file. If no single item is the main one, resource_type is null.

## Notes file

For every report where you hesitated, or where there was more than one item, write a line in
`eval/heldout_v3_notes.txt`: the report number, the main item, and what you left out.
