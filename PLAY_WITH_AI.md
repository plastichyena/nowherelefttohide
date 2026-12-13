# Play Nowhere Left to Hide with an AI

This repository is designed so an external AI/LLM can play the same game rules as a human without reading private `GameState` internals. The current release is v1.7.4.


## v1.7.4 board images (optional)

`board-image` writes a PNG of the board as the player sees it — hexes, units, facilities and Fog of War — only when you ask. `play-turn`, `step`, `status` and `query` never create images, and `board-image` never uses a Decision, a Revision or RNG.

```bash
./run-session.sh board-image --session=my-game
./run-session.sh board-image --session=my-game --view=turn-start
./run-session.sh board-image --session=my-game --frame=area --center=24,25 --radius=8
```

On Windows PowerShell use `.\run-session.cmd` with the same arguments.

The command prints one small JSON object: the absolute image path, width, height, bytes, sha256, the Revision and turn that were drawn, and a hex-to-pixel formula. Open the PNG with your own image tool when you need it; the image bytes are never printed.

- `--view=current` (default) draws the committed state now. `--view=turn-start` draws the first public state of the current turn.
- `--frame=full` (default) shows the whole map zoomed out, with simplified unit shapes. `--frame=area` shows board artwork around `--center=Q,R` within `--radius` hexes (3–12, default 8).
- Images contain only public information, the same as `query`. Enemies outside vision are not drawn. There is no option to change the viewpoint or remove Fog of War.
- Names, numbers and IDs are not written on the image. The JSON state and `query` remain the source of exact values; use the image to orient yourself or to show progress to a person.
- Images cost many input tokens. Good moments: once at a turn start, before a large move, after an unexpected loss, or when your operator asks to see the board.
- You can run it from a second process while an interactive `play-turn` is open. If it fails, nothing was written and the Session is unchanged; keep playing.
- Files are never overwritten. Asking again for the same image returns the existing file with `reused: true`. Use `--out=PATH.png` to choose the path.
- Board artwork is licensed CC BY-NC 4.0 (see `ASSETS_LICENSE.md` in the package).

## v1.7.4 compatibility

v1.7.4 keeps Game Rules 21.0.0, Save Format 28 and every Session, Artifact and API schema from v1.7.3. Sessions and Checkpoints continue only on the build that created them, as before. v1.7.3 public Artifacts can still be watched in the replay viewer.

## v1.7.3 terminal score and compatibility

Official terminal results contain a frozen `terminalScore` (`terminal-assets-v1`). Healthy player-managed people include facilities, human units, pending formations and healthy checkpoint pools, once per person. Unrescued neutral survivors are excluded. Initial facilities are evaluated at the end, including healthy recaptures. New units earn population points but no independent unit-count bonus. Crowding is reference-only, with no score/ranking/tie-break effect. Default weights are 100/300/50; exact points and large totals are decimal strings. Strict comparison requires matching score version, coefficients, Rules, complete Config hash, scenario, seeds, map/generator/fallback and deployment basis.

Wins use A+1 and losses A-P; additional assets improve either outcome. Runner limits and technical failures without a formal Core result remain unscored. Completed current Sessions can export their recorded result through the official CLI. Exact v1.7.1 normal Saves receive validated migration: ongoing games reconstruct the original denominator, completed results remain legacy-unmeasured. Earlier Saves and v1.7.1-or-earlier Sessions, Checkpoints and executable/public Replays are rejected non-destructively. This is format-specific support, not a general version-check bypass.

## Reading before and after an action

- Read `api.queryContract` for the chosen target. Use returned IDs and typed actions unchanged: `units` / `facilities` use filter `id`, `attack-candidates` uses `unitId`, and `Attack` uses `attackerId` / `targetId`. A CLI query input file contains filters directly; a play-turn query nests them under `filters`.
- Keep the raw preview response intact. If a display helper shortens it, produce a separate display value and evaluate risk from the original response. Missing, `null`, omitted and empty risk collections do not mean the same thing.
- `legal:true` only establishes legality. For movement, inspect `movement`, `contactRisk` and `summary.movement`; for shooting, inspect `combat.conditionalCounterattack` and `combat.gasExplosion`; for artillery, inspect its `artillery` object: `unitRisks`, `populationRisks`, `immediateDefeatPossible` and `limitations`. Include friendly deaths, known civilian losses and unknown population risk in the decision. Artillery's conservative risk and direct expected damage are different quantities.
- After every committed action, use the returned revision and actual position, HP, Fuel and Attack Charges. Movement interception may stop a unit and consume its reaction charge; the move may also change target visibility. Re-query or re-preview the next attack and any artillery shot near the moved unit. `preview-batch` evaluates each action independently at one revision, not sequentially on predicted intermediate states.
- Read `accepted`, `replayed`, `stopReason` and unexecuted plan indexes separately. `unexpected_unit_damage` can follow a successful, correctly predicted action: explicit `expectations.playerUnitHp` bounds govern that attention stop. It is not automatically an execution error or a reason to resend with a new ID.
- For branches, distinguish stored `currentPolicy` from `managed` / `activeCheckpointId` and observed `latestPublicFlow`. For facilities, distinguish recovery from actual operation, worker-transfer eligibility and production stop reasons. Use candidate queries for current production/build limits and blockers.

## v1.7.0 maps and decision contracts

All starts default to `mapMode:"random"`. Use `mapMode:"fixed"` explicitly for the legacy layout. `seed`, `mapSeed` and `gameplaySeed` are safe integers; each omitted individual seed inherits `seed`. Example: `reset({scenarioId:"una",seed:7,mapMode:"random",mapSeed:42,gameplaySeed:7})`. CLI: `new --session=demo --scenario=una --seed=7 --map-mode=random --map-seed=42 --gameplay-seed=7`. Batch CLI accepts the same map flags. UNA rejects Config overrides; custom validates them without API-side correction.

Keep `mapDescriptor`, the effective Config, build identity and saved actual map for reproduction. `mapHash` covers public static geography only. It cannot reveal hidden enemies or populations. Human generation is cancellable; custom corrections require explicit approval and another validation. A named fallback remains an inland random-series map. The initial manifest is derived from the actual 28 permanent facilities, of which 8 are owned; 4 checkpoints are separate.

- Supply starts at the capital. Each sector radius is `max(initialRadius, capital-to-active-post distance)`. Preview reports before/after radii and affected facilities. Roads affect movement, independently of supply.
- Get typed actions from `attack-candidates`. `Attack` uses `attackerId` and `targetId`; `AttackHex` uses `attackerId` and `position`. The `attack-candidates` filter uses `unitId`; `units` and `facilities` use `id`. Pass the returned action unchanged to raw preview, or wrap it in the Session envelope with the current revision and request ID. Refresh stale candidates before sending.
- Preview is a prediction: IFV overrun entries use `wouldExecute`. Move summaries distinguish legal/reached/stopped, HP, Fuel and Charge. Public combat previews retain terrain-adjusted damage, kill expectation, conditional counterattack and Gas detail. `friendlyFirePossible:false` is not a Gas safety guarantee. Gas projections exclude airborne units, unowned population, unseen chains, reanimation consequences and future enemy phases as described in `limitations`.
- Recovery uses `deriveUnitRecovery`: current activity, supply, projected capped amount, timing and reasons are shared with Core. Preview remains conditional on survival and supply at recovery time. Unknown values are `null`; inapplicable recovery has an explicit reason; compact collections report omissions and detail queries.
- A successful accepted action may trigger an attention stop. `expectations.playerUnitHp` must explicitly cover the relevant unit and bounds; expected damage is never approved automatically. Check `accepted`, `replayed`, stop reasons and unexecuted indexes. Query request status before resending; retry with the same request ID and identical payload. A replayed response is not a new execution.
- Use the formal `result` and reason at Game Over. Progress actions are unavailable. Retrieve the final result and public Artifact/Replay. Zero military population or an enemy at the capital alone does not establish defeat while the current victory/defeat rules say otherwise.

The versioned sections below describe retained mechanics. The current compatibility boundary is the v1.7.4 release boundary.

## v1.6.9 scenarios, IFV and authoritative action summaries

Start UNA with `reset({scenarioId:"una",seed:7})`, `createAiSession({initial:{scenarioId:"una",seed:7}})`, or `node scripts/run-session.mjs new --session=una-demo --scenario=una --seed=7`. UNA uses the release defaults and rejects every `configOverrides` argument. `custom` retains configuration controls. PRH and AC are unavailable. Seeds are safe integers; the API default is1. The human form retains its generated initial Seed. Resumption uses the recorded scenario, Seed and Config.

Every Core preview and batch item contains `summary` (schema2.0.0); actual Agent/Bridge results and Session decision records contain the same typed result summary. Compare `baseRevision`, `resultRevision`, `legal`, `accepted` and `reasonCode`. `phase:"prediction"` never asserts acceptance. Move summaries distinguish `predictedPosition` from `actualPosition`, `destinationReached`, `interruptionReason`, remaining charges, overruns and destruction. Resources, population movements, production reservations/completion, construction and turn/outcome are included. `changes` is bounded to12 entries with `total`/`omitted`; use its detail queries and the current revision for more. EndTurn forecasts are conditional, not a prediction of hidden enemies or RNG.

From a source checkout, run the public-only example:

```sh
node node_modules/vite-node/vite-node.mjs --script examples/v170-public-turn.ts
```

The portable package also includes a dependency-free public CLI example:

```sh
./runtime/node/node examples/v169-portable-turn.mjs
```

It creates a separate UNA example Session, using only CLI responses. Its report template and evidence extractor are shipped in `validation/` and `scripts/`. The checkout example additionally prints route reachability alongside the Move preview: `currentSingleAction.reachable` alone does not establish actual arrival.

Both examples preview and execute at the same revision, stops on illegal previews, treats `stale_revision` as a reason to re-observe and replan, uses the actual response, and re-queries enemies instead of shooting a destroyed ID. Queries `units` and `facilities` use `filters:{id:"..."}`, not `unitId` or `facilityId`.

IFV: Army Base only, population4/Food80/Civilian50/Military170/Fuel150, one-turn Recruit production, lifetime1 including reservations and destroyed units. HP200, ATK16/20, range/vision5, MP10, military capacity120, fuel100, charges3/4. Every shot (including range0 anti-air) and suppression check costs20 military goods; shortage does not permit a weak shot. Movement pays terrain MP and10 Fuel per entered hex, with one last partial-fuel step. It can capture, recover checkpoints, contain and suppress.

IFV movement follows the automatic minimum-MP route through Zombie occupancy. Overrun kills every Zombie type immediately, taking enemy ATK×remaining charges as raw damage. Before each step HP must exceed impact plus the target Gas explosion (30, Urban15). Other Gas chains are resolved normally after entry and can be fatal. The IFV ignores ordinary movement interception, keeps its shooting charges/ammunition and earns no proficiency kills from overruns. Preview uses only visible enemies and warns about Gas/cargo risk.

`BoardTransport {unitId,transportId}` and `DisembarkTransport {transportId,destination}` support IFV and helicopter. An adjacent infantry unit boards, consuming its own action only. No same-turn disembarkation; disembarked infantry has no voluntary actions but retains reactions. Only carrier fuel0 accepts the infantry's rescue Fuel, capped at100 for IFV. Cargo has no independent occupancy, vision, supply or recovery, but upkeep continues. Carrier death counts crew and cargo once; only cargo reanimates when occupied.

`checkpoint_active_missing` remains critical for each unmanaged branch until restored, with query links. `infectedPopulation:null` means unknown, while0 is a known zero. Recovery details explain missing conditions, garrison suppression readiness and conditional next-turn operation. Containment is not clearance.

Use the [public play report template](validation/play-report-template.md) to separate intention, observed execution and inference. `node scripts/extract-public-evidence.mjs path/to/transcript.jsonl` extracts event-backed evidence and explicitly labels query legality as unexecuted. Record normal in-game losses, rejected actions, input/query errors and technical failures separately.

## v1.6.9 decisions and playback

- Natural arrivals still occur every 2–4 turns per branch, with minimum10 and maximum `20 + floor(max(0, resolvingTurn - 1)/2)`. Read each branch/checkpoint `arrivalRange.current`, `next` and `growth`. The crowding threshold is60, separate from screening capacity20. Screening and approved pools do not add waiting crowding.
- `RelocateCheckpoint.checkpointId` must be the branch current `activeCheckpointId`. Query checkpoints after every relocation. Preview returns the old physical post's waiting/screening/approved/infected pools and resulting role; all remain at that post. The destination has no reusable future ID until execution succeeds. Errors retain `unknown_operational_checkpoint` and provide active/unknown distinctions and current active ID in details.
- In a resident `play-turn` stream send `{"type":"status","expectedRevision":0}` using the current revision (or omit it). `status-result` is read-only; it does not consume a decision or reset the action ceiling. Fresh CLI status validates stored history; resident continuation reuses only the matching validated generation.
- Move preview `contactRisk` reports visible enemy IDs, distance, base/latest/maximum-next movement, range and public terrain/wall conditions. Maximum includes possible pursuit+3. Hidden enemies and future targeting remain unknown. Advice does not restrict an otherwise legal withdrawal.
- Preview recruitment and worker withdrawal: powered city residents produce Civilian Goods up to the soft cap; cities do not produce Food. Lost resident output can cost more than the new unit upkeep. Inspect `capitalResidentDelta`, `capitalResidents`, source counts and next-EndTurn production before acting.
- Deployed Field Artillery cannot fire within10 hexes. Human deaths create the corresponding zombie: Riot Police→Riot Zombie, Soldier/artillery→Soldier Zombie, Special Forces→Pack. Gas explosions can create additional ordinary zombies; defeating the gas carrier alone need not complete a Final Horde group. Read public victory/group progress.
- If an action response is lost, retry the identical payload and same requestId. On `stale_revision`, obtain status/query, reconsider the action and use a new requestId at that revision.
- Living wire walls permit at most two adjacent living walls per new/existing wall, including rings. Reveal the new hex, its neighbors and the neighbors of adjacent walls. Zombies choose the fewest traversable hexes with coordinate ties, then spend terrain MP while moving; an adjacent next-step wall can be attacked at MP0 if charges remain, and that movement stops after the attack.
- Riot Zombie now has HP75; human Riot Police is unchanged. Simple Farms have no count cap, including seven or more, but still require legal land/resources/labor.
- Normal, Replay and Live viewers share recorded public paths and damage/appearance effects, with a skip control. Core resolves independently of playback. Pause, seek and exit cancel callbacks. The viewer accepts public v1.7.3 and v1.7.4 recordings with compatible schemas.

## v1.6.9 economy, pursuit and public information

- Military Factories convert CG10 to MG3 per operating worker. Healthy civilians, facility/base workers and healthy checkpoint queues consume Food1 per person. Every Human Unit population and conscripted reservation consumes Food2, including cargo and helicopter crew. These are consumption weights, not extra people; military personnel remain outside starvation-death allocation.
- All nine Zombie types use base MP on the first eligible phase with `visible_population`, `inherited_horde`, `wave_capital` or `capital`, then base+3 on consecutive qualifying phases. Changing between those targets preserves continuity. `noise`/`idle` immediately clears it, and reacquisition waits one phase again. Base MP is unchanged. Visible units expose `baseMovement`, `appliedMovementBonus` and `effectiveMovement` from the last resolved phase, not a guaranteed next-phase forecast. Private target/memory fields remain hidden.
- Unowned facilities' `healthyPopulation`, production `healthyWorkers`, candidate `currentWorkers` and source `healthyPopulation` are `null`, not zero. Owned eligible source populations alone contribute to `availablePopulation`. Do not infer survivor counts from candidate reasons, filters, previews or public changes.
- Checkpoint destinations and every capital-side branch road Hex through them must be currently visible. Read `routeVisibility.missingVisibleHexes`; explored tiles alone do not qualify. Reference routes do not promise a legal unit Move. If `actionRequired=false`, no Move is needed. A different friendly unit occupying the destination still blocks it. After every accepted action, query the current revision again. Adjacent enemies do not alone prohibit withdrawal; read interception and remaining attack charges from the result.
- The play-turn action ceiling remains 256. On `decision_limit_reached`, read current status, revision, context and relevant queries, then start the next play-turn from that revision. If a submitted request's response is lost, query its request result or retry the exact same request ID and payload; never assign a new ID to an uncertain retry.

Previous validation, clean installation and remaining security findings are recorded in [v1.7.3 acceptance](https://github.com/plastichyena/nowherelefttohide/blob/main/validation/v173-final-acceptance.md). The previous [v1.7.2 acceptance](https://github.com/plastichyena/nowherelefttohide/blob/main/validation/v172-acceptance.md), including its failed clean install and limited follow-up regression, is retained as historical evidence. Map-generation evidence is retained in [v1.7.0 acceptance](validation/v170-acceptance.md). Earlier fixed-seed evidence remains in [v1.6.8 acceptance](validation/v168-acceptance.md). Additional external-model seed4 gameplay is separate from the portable external-AI smoke test.

The Player package includes its own Node executable; updating system Node does not update an existing ZIP. Packaging requires patched LTS Node 22.24.0+, 24.24.0+, or 26.15.0+ within those major lines. CI and portable builds pin Node 26.15.0. Keep old packages and their Sessions together: v1.7.1 normal Save migration is supported, while cross-version Sessions/Checkpoints/Replay and unpublished v1.7.2 test data are not migrated.

The portable Player packages produced by GitHub Actions contain a bundled Session CLI, a standalone Linux x64 or Windows x64 Node.js runtime, the Session launcher, this guide, build identity, and the required license notices. They deliberately do not contain the repository checkout, `node_modules`, TypeScript, Vite, Vitest, development scripts, or board images. No separate Node.js installation or `npm install` is required after extracting a package.

## v1.6.9 aviation and candidate queries

Air Base and nuclear first-capture deadlines are Turn10 actions; uncaptured objectives expire at Turn11. Air Base capture awards Food100/Military100, without a free Soldier. Special Forces additionally require a healthy survivor and no pre-capture fall. Empty timely capture avoids the deadline Pack; a prior fall keeps its already committed Pack. Nuclear rewards do not require survivors. Each blocked reward or failure spawn waits independently, with no duplicate population.

An operational, supplied, powered Air Base produces a `multipurposeHelicopter` in one turn for population2, Civilian100, Military140, Fuel500. It arrives Recruit/landed with HP100 and stores40/500. Lifetime limit1 includes reservations and placement wait. Forfeiture releases an uncompleted reservation without refund; death never releases a completed slot. Helicopters cannot capture, recover, suppress or contain. Flying movement50 ignores ground occupancy and terrain; landed movement0. Flying vision10 ignores terrain obstruction. Only Hunter/Pack can target flying aircraft. Flying aircraft ignore Gas/artillery blasts and terrain defense.

Actions: `TakeOff {unitId}`, `Land {unitId}`, `BoardAircraft {unitId,aircraftId}`, `DisembarkAircraft {aircraftId,destination:{q,r}}`, `LaunchMilitaryDrone {facilityId,target:{q,r}}`. Existing `Move`, `Attack`, `ProduceUnit`, and `EndTurn` use the same Core. No normal landing on the takeoff turn or takeoff on the landing turn. Attack forbids subsequent movement but permits landing after an earlier-turn takeoff. Full ammunition is required for every attack: 2 at distance0–1, 4 at distance2; landed aircraft react only. Shared charges are1/1/2. Flight costs5 Fuel/Hex, then1 at EndTurn after radius15 noise. Fuel1–4 permits one step before emergency landing; long paths stop at exhaustion. Emergency landing may select a legal adjacent Hex, or crash with cargo if none exists. Public preview shows candidates/risks, never hidden occupancy or the RNG result.

Board any adjacent eligible Police/Soldier/Riot/Recon/Special Forces into one landed aircraft. Infantry may board after moving, but not after attacking or suppressing. At aircraft Fuel0 only, transfer as much infantry Fuel as capacity permits, retaining the remainder. Cargo retains ID, population, supplies and upkeep, without independent occupancy, vision, supply, actions or recovery. No same-turn disembark. After disembarking, infantry cannot voluntarily act until next Player Turn but may react using remaining charges. Landed supplied aircraft refill only during the normal turn process; landing itself is not an instant refill. Cargo deaths follow normal type-specific reanimation, with pending fallback if blocked; unbridged water prevents reanimation.

Military Drone launch costs national Fuel equal to Hex distance×5 (same Hex0), needs a supplied/powered/operational owned Air Base, and reveals radius10 through terrain. A Turn20 launch lasts through Turn24 and expires before Turn25; base loss does not cancel it. One active drone only. Read public `militaryDrone`, per-unit aviation capabilities/reasons, cargo links, remaining stores and `productionLedger`.

Query `production-candidates` for costs, legality, specific reasons, reservation/readiness, current placement outlook and lifetime slots. Placement outlook is not a future guarantee and does not invalidate an otherwise legal waiting reservation. `attack-candidates` supports all owned units or `unitId`, target-kind and legal-only filters; landed/cargo/inactive units retain concrete reasons. `enemies` contains currently visible enemies only, including charges, movement/attack flags, Wave membership and `canTargetAir`. Checkpoint candidates expose only visible actual `blockingEnemyIds`; an empty list does not guarantee absence of hidden blockers. Worker previews return all `populationMovements` and `facilityResidentDeltas`.

```bash
./run-session.sh query --session=my-game --target=production-candidates --revision=0
./run-session.sh query --session=my-game --target=enemies --revision=0
./run-session.sh preview-batch --session=my-game --revision=0 --input=actions.json
```

`actions.json` is an array of1–100 action DTOs. Every item is independently previewed from the same current revision; order is preserved and illegal items keep their Core reason. It is not a sequence simulation. State, RNG, revision and event/action sequences stay unchanged; stale revisions reject the whole request. For WebMCP use `nlth_preview_actions({generation:1,baseRevision:0,actions:[...]})`; the same API is `AiSession.previewActions`. Read the current query contract for filters and pagination; no candidate truncation is silent.

Temporary Housing produces0 Civilian Goods at all occupancies/power/supply states; upkeep continues. Positive facility power capacities are doubled, generation unchanged. Military Factory converts10 Civilian Goods into3 Military Goods per worker. Wave directions remain unchanged, base totals per direction are10/11/19/16/20 (variant slots5/8/11/11/12), weights Normal40/Police10/Soldier10/Riot5/Hunter15/Gas15/Screamer5. Hunter and Gas are uncapped per direction; Riot remains capped. Balanced AI evaluates actual production, flight combat, landing supply, infantry delivery, drone coverage and stranded-aircraft rescue using public information.

Normal UI, Replay and Live share assets for Air Base, landed/airborne aircraft, cargo and drone vision. ▲ indicates flight; ▣ indicates cargo; D/cyan area indicates drone vision. Normal UI offers separate ground/air selectors on an overlapping Hex. Read Help for rules and Board Legend for appearance.

## v1.6.9 artillery and shared viewers

`fieldArtillery` is produced only at an Army Base in one turn, Recruit/Packed, for population 5, Civilian Goods 100, Military Goods 200 and Fuel 100. Reservation includes its starting ammunition/Fuel 100/100; completion never charges again. The lifetime limit is two including pending reservations/placement. Destruction does not restore a slot; forfeited reservations release the slot without a refund. Public `productionLedger` reports completed, reserved, limit and remaining counts.

`ChangeUnitMode {unitId,mode:"packed"|"deployed"}` requires an unused player turn. It costs no stores and locks movement and all attacks/reactions until next Player Turn. Packed: HP25, Vision5, Move10, Range1, Attack7/9/9, ammunition4 and Fuel10 per MP (zero Fuel: emergency MP1). Deployed: Move0, Range10–200 inclusive, Attack40/50/50, ammunition50 minimum, no automatic interception/counterattack. Both modes have one charge at all proficiency levels. Neither mode can capture, restore checkpoints, suppress or contain infection. A destroyed artillery unit reanimates as one Soldier Zombie.

Use `AttackHex {attackerId,position:{q,r}}` for a currently visible empty/enemy/water/site Hex, or `Attack` with a visible enemy ID. Walls do not block fire. Recruit hits50%, otherwise uniformly scatters to distance1–2 Hexes; Regular hits50%, otherwise distance1; Veteran hits100%. Scatter is clipped to map bounds, includes water and can leave weapon range. Impact/full and adjacent/half damage apply terrain separately to ground units and internal populations. Airborne helicopters and transported infantry are excluded from direct artillery/Gas area damage; landed helicopters are ground targets. Population draws sample without replacement across healthy/infected/queue/grace pools. All direct damage resolves before Gas chains; direct zombie kills alone give experience. Gas explosions use Human30/Zombie15 before terrain. Artillery noise covers both the source and actual impact (radius40 each), deduplicates recipients and prioritizes the source on overlap.

Always preview at the current revision. Typed artillery previews expose `possibleImpactHexes` with probabilities, `possibleBlastHexes`, `friendlyFirePossible`, `friendlyUnitIdsAtRisk`, `unitRisks`, `populationRisks`, terrain multipliers, direct expectations and conservative known Gas-chain risk. Unknown neutral populations remain unknown. Preview never draws or reveals execution RNG. Re-preview after a revision change. Human UI confirms collateral danger; legality does not enforce external AI strategy.

Built-in AI normally rejects collateral risk, including possible neutral survivors. An emergency requires all five: an owned site may fall next enemy phase; no adequate other-unit plan considering movement/range/charges/ammunition; defense success probability increases; expected people lost by next Player Turn decreases; no possible immediate defeat for any public outcome. Unsupported targeting, chain, infection or alternative-plan estimates deny the exception. These are public estimates, never hidden-threat guarantees.

Infection-free ruined checkpoints recover after an action resolves when a capable human occupies the Hex and no enemy shares it; adjacent enemies do not block recovery. Roles become Active, Standby or Dormant according to branch slots. `RelocateCheckpoint` needs `checkpointId` and `position`; optional `branchId` is inferred when omitted and rejected when inconsistent. Player Recon Teams use the same route-query faction boundary as other Humans.

Live and Replay use the same public board renderer, mode-specific assets, pan/zoom/fit and entity details. Updates retain viewpoint and selection; missing/non-public entities clear stale selection. Wave public fields are `variantSlotCountPerDirection`, `possibleVariantTypes`, `extraWaveSlots`; old names have no aliases. Soldier is the display name for internal `nationalGuard`.

## v1.6.9 health, expedition and context handoff

- Leave one healthy Capital resident when moving people, assigning workers or recruiting. Other eligible cities supply the remainder. Preview returns the before/after Capital population and exact rejection reason.
- Normal screening takes 2 turns and accepts everyone with a fixed 5% latent infection probability per accepted person. Strict takes 5 turns and has no screening-derived infection. Pass Through starts at 25% and reaches at most 60% with waiting crowding and health stress. Infection is drawn separately for the people actually received at each destination; approved redistribution does not reroll.
- Only waiting people undergo queue-environment infection. At zero stress, waiting 60/120/180 gives 0/1/2% per person, maximum 12% after stress. Screening and approved remain vulnerable to starvation and direct infection.
- Food and Civilian Goods deficits update stress to `clamp(0.75 * current + 0.40 * deficit, 0, 1)`. Facility environmental infection is at most 3% per healthy person and also depends on city crowding and occupied Housing outages. Garrisons suppress existing spread but do not prevent these new infections. Strict does not protect later living conditions.
- Food deficit accumulates to 7. Above 2, starvation rate is `min(0.10, deficit * max(accumulationAfter - 2, 0) * 0.02)`. Full supply stops deaths and reduces accumulation by 0.5. The national fractional carry persists and exact deaths are apportioned across healthy facilities and waiting/screening/approved. CG deficits cause no direct deaths. Tiny production cannot bypass starvation.
- New indirect infections spread from the next EndTurn, while conversion, interruption and zero-healthy-population falls remain immediate. Direct zombie contacts/attacks and Gas explosions retain their existing behavior. Read `publicHealthForecast` and detailed `forecast` for causes, eligible counts, probabilities, expected infections, starvation allocations and deferred cohorts. Expected infections are conditional estimates, not guaranteed losses.
- Water blocks all ground units; road-over-water bridges cost 1. Water and bridges prohibit construction. Fixed maps place the nuclear plant beside the seed-selected bay; random inland maps use their generated water layout. Both start with one empty, neutral nuclear plant outside initial Supply. Owned, staffed, uninfected, operational and supplied nuclear workers each generate 500 electricity without Fuel, up to 2500. First capture by Turn10 gives one ready, fully loaded Regular Special Forces unit even outside Supply. If uncaptured, a Pack appears at Turn11. Blocked rewards stay pending and count five reinforcements only on actual placement.
- Special Forces cannot be produced. They have HP50, Attack15, Range2, Movement10, Regular3/Veteran4 shared attack charges. Any death reanimates a Pack. Pack has HP50, Attack15, Movement10 and five attacks: unmitigated damage can kill Riot on open ground. Prepare for every kind of threat in the Final Horde; hidden allocations are never public.
- `refineryAllowance.netBurn` and `estimatedTurnsRemaining` use the next-EndTurn operating plan, including Oil credits. Three or fewer turns warn; next-turn exhaustion is critical; net burn zero clears runway risk.

`status.contextHandoff`, each `play-turn` start, and `query --target=context-handoff --revision=N` reconstruct the latest public truth. Automatic derived checkpoints occur every 5 completed Turns or 128 canonical Decisions since the previous automatic checkpoint. Formal legal rejections count; malformed input, reads, previews and requestId retries do not. Manual queries do not reset the automatic counter. Each bounded collection reports totals, omissions and revision-pinned detail queries. Critical warning groups, lineage, locale and Fair Play are retained. Keep human-facing comments and decisionSummary in preferredCommentLocale throughout the Session. After handoff, use the current state and query only needed details instead of rereading old tool output. Complete history, Replay and Artifact remain canonical and intact. Handoff is public information, not private engine state or private reasoning.

Version boundaries: App1.7.4, Rules/State/Config21, Save28, Agent/Observation/Bridge26, Artifact25, Session/Checkpoint22, Action4, Query1.7, Summary2, PlayTurn1.3 and AiSession1.5. Only exact v1.7.1 normal Saves have the migration described above. v1.7.1 and earlier public replay artifacts are rejected non-destructively; keep the original ZIP.

## v1.6.9 decision aids and query discovery

Read `observation.importantChanges` after an action and on resume. Status retains important changes from the latest accepted EndTurn through the current decision, so an intervening move does not erase a production loss. Summaries are capped at ten entries and inner arrays at ten values; use their count/omission metadata and revision-pinned history hint for the full record. Branches exclude the parent's later decisions. `observation.combatHazards` lists up to five legal lethal Gas attacks that would kill public friendly units or topple owned sites; query units for complete attack previews before choosing an attack.

Resource `runway` under strategic forecast distinguishes current conditions from a hypothetical loss of the largest producer. Shortage turn 1 means the next EndTurn; zero remaining stock is not itself a shortage if that turn's demand was met. These are static estimates, not predictions of enemy actions. A null estimate carries `not_depleting`, `non_storable`, or a calculation-unavailable reason. Keep the existing `forecastSummary.endTurn.maintenanceBreakdown` in your assessment. Query road branches for `preparedPostCount` and `fallbackAvailable`; the latter describes structural fallback, not safety from hidden enemies.

Discover the JSON Schema 2020-12 query contract from your own Session:

```bash
./run-session.sh query --session=my-game --target=api --revision=0
./run-session.sh query --session=my-game --target=strategic-map --revision=0 --input=graph-filters.json
./run-session.sh query --session=my-game --target=route --revision=0 --input=route-filters.json
```

Replace revision 0 with the current returned revision. `graph-filters.json` contains `{"collection":"nodes"}` (use `edges` for the edge pages). `route-filters.json` can contain `{"moverUnitId":"police-1","destination":{"kind":"facility","id":"capital"}}`, using actual IDs from your Session. Without a mover, provide both `source` and `destination`; that is a general reference route, not a promise that a unit can move there this action. Raw Hex paths are opt-in with `includeHexPath`; `ranges` pages strategicNodes, supplyTransitions and hexPath independently (default 100, maximum 500).

The CLI input file is the filter object itself. In a play-turn query it goes inside the `filters` envelope:

```json
{"type":"query","target":"strategic-map","expectedRevision":0,"filters":{"collection":"nodes"},"pageSize":100}
```

Unknown filters, invalid types and unsupported enum values are errors, not empty successful queries. CLI failures emit `{ "ok": false, "code": "...", "error": "..." }` to stderr and exit nonzero. `RelocateCheckpoint` requires both `checkpointId` and `position`. v1.7.0 and older Saves and v1.7.1 and older Artifacts, Sessions and Checkpoints are incompatible; start a new v1.7.4 game. Wall HP is 20 and Horde Zombie maximum Attack Charge is 4; other zombie types retain their own configuration.

## Playing a Session

### v1.6.9 input and planning rules

Always check `accepted` as well as `ok`: `ok: true` means the protocol command returned a result. `ok: true, accepted: false` means a structurally valid action was rejected by Core and recorded as a rejected Decision. Malformed actions fail with `invalid_action_input` without consuming a Decision or changing State/RNG. Unknown fields are rejected by Preview, Step, both Play-turn modes, and AiSession. For example, `ProduceUnit` accepts `unitType` and optional `destination`; it does **not** accept `facilityId`.

Construction filters accept `{"facilityType":"checkpoint"}` and `{"actionType":"BuildConstructibleFacility"}`. Read the revision-bound `query api` schema for all supported filters.

A finite-plan action may use `expectations.allowedNewCrisisReasonCodes` and `expectations.allowedWorsenedCrisisReasonCodes`, such as `["production_outage"]`. Only the listed reasons are exempted for that action. Other crises, discovered enemies, unit loss, unexpected damage, interrupted moves, rejected actions, Game Over and completed EndTurn still stop the plan. Omitted/empty lists retain the safe default; unknown reason codes are input errors.

`importantChanges.facilityChanges` records unintended losses of healthy residents/workers, including still-operating factories, with before/after population and projected output deltas. Intentional assignments and transfers alone are excluded; losses occurring alongside them remain visible. Status/Compact retains these changes since the latest accepted EndTurn.

Enemy adjacency can remove legal Move actions: consider retreat before contact. Attack then Move is forbidden. Move then Attack is possible only with remaining charge and other requirements; interception while moving may consume that charge. Worker operations cannot enter/leave an infected facility. Both cities in a population transfer, including Capital, must be safe and eligible in the turn-start snapshot.

Recruitment has one pending reservation **per facility**, with independent slots at different facilities. Ordinary recruitment consumes a global action. The free Army Base Soldier reward consumes no reservation slot.

New games begin with four active Normal checkpoints at radius 5; all additional construction and relocation costs 25 Civilian Goods. City-1 and Military Factory-1 are already owned. There are 110 healthy civilians, seven regular player units (four Police, one Riot Police, one Recon and one Soldier), stocks 330/355/175/192, and exactly 50 zombies (40 Normal, 4 Gas, 4 Hunter, 2 Screamer).

Temporary Housing accepts at most 10 healthy plus infected residents. Strict screens 20 people in 5 turns, accepts 100% with zero screening infection, and is still slower than Normal. There is no fixed safe population: compare runway, `guaranteed_resource_defeat`, production capacity and queue demand before admitting more. Keep defenders for Capital, Power Plants and principal Food/Civilian Goods producers when threats approach. Police/Riot Police can suppress Capital infection without civilian damage.

In a repository checkout, `npm run session -- ...` builds the ESM bundle only when missing or when its dependencies change, then runs it with Node. Warm commands do not start Vite or transform TypeScript. `npm run session:dev -- ...` retains the development path; `npm run build:portable-session` builds explicitly. Portable and checkout use the same Session CLI module. Interactive `play-turn` remains the recommended path within a turn.

Give the extracted package (or its ZIP) to an AI environment that can inspect files and execute local commands, then ask it to play the game. A useful prompt is:

```text
Play Nowhere Left to Hide as the governor. Use the Session CLI and only its public observations, legal actions, action results, events, and your own Public Decision Log. Create a Session, then use play-turn so one Node process stays open for the current turn. Read each JSONL result before choosing the next action, include a unique requestId and the returned expectedRevision, and explicitly submit EndTurn. If an action reports a stopReason, reassess from the returned Compact state and query details before continuing. If this response must end, close the process and report the Session ID so the next response can resume it. At the end, report the result and retain the artifact.
```

## Portable package commands

From the extracted package root, create a persistent Session:

```bash
./run-session.sh new --session-id=my-game --seed=1 --agent-id=my-agent --preferred-comment-locale=en
./run-session.sh play-turn --session=my-game
```

On Windows PowerShell, use the matching bundled launcher:

```powershell
.\run-session.cmd new --session-id=my-game --seed=1 --agent-id=my-agent --preferred-comment-locale=en
.\run-session.cmd play-turn --session=my-game
```

`play-turn` starts by returning one JSON object containing the current Compact state and protocol capabilities. Keep its stdin/stdout handles open across tool calls. Send one JSON object per line and read one JSON response line before sending the next request:

```json
{"type":"query","target":"legal-actions","expectedRevision":0,"pageSize":100}
{"type":"preview","action":{"type":"EndTurn"},"expectedRevision":0}
{"type":"action","action":{"type":"Wait","unitId":"unit-1"},"decisionSummary":"Hold this supplied position.","expectedRevision":0,"requestId":"turn-1-wait-unit-1"}
{"type":"action","action":{"type":"EndTurn"},"decisionSummary":"No higher-priority legal action remains.","expectedRevision":1,"requestId":"turn-1-end"}
```

Every accepted or rejected Action is saved before its response is written. If the connection ends after commit, resend the exact request with the same `requestId`; the response has `replayed: true` and the Action is not applied twice. Reusing an ID with different content is rejected. A successful EndTurn or Game Over closes the process. EOF, explicit `{"type":"close"}`, idle timeout, and the request limit close it without inventing EndTurn or Wait; the closing line reports the saved Revision.

`preview` is read-only: it validates one `GameAction` against the returned Revision and projects its public immediate and next-EndTurn effects without consuming a Decision, changing State, or advancing RNG. In single-command mode, send the raw action object and provide the Revision explicitly: `printf '%s\n' '{"type":"EndTurn"}' | ./run-session.sh preview --session=my-game --revision=0`. Preview an EndTurn again after any action that changes resources, workers, population, power, Supply, or combat state.

Protocol `1.3.0` accepts at most 1 MiB per JSONL line, 256 requests per process, and 64 Actions or 8 MiB per finite-plan file. The default idle timeout is five minutes; `--idle-timeout-ms` accepts 100–3,600,000 ms. Requests are processed serially with one pending write, stdout honors pipe backpressure, and process-local payload/Runtime caches are bounded and released on close. One live `play-turn` writer is allowed per Session. A legacy `step` or another external commit may still advance the Session; the next interactive request then returns `stale_revision` with the current Compact state so the caller can recover. Run `./run-session.sh --help` or `.\run-session.cmd --help` for the machine-readable schemas and limits. `query api` retains the Agent API fields at top level and adds the same Session capability object at `sessionPlayTurn`.

If the AI host cannot retain a process handle, put a finite plan in `turn-plan.json` and run one process:

```json
{
  "expectedRevision": 0,
  "actions": [
    {"action":{"type":"AssignWorkers","facilityId":"farm-1","workers":5},"decisionSummary":"Restore food output.","requestId":"turn-1-workers"},
    {"action":{"type":"EndTurn"},"decisionSummary":"Complete the reviewed domestic plan.","requestId":"turn-1-end"}
  ]
}
```

```bash
./run-session.sh play-turn --session=my-game --input=turn-plan.json
```

Use finite plans for actions whose intervening public results do not require tactical reassessment. The runner stops on rejection, interrupted movement, unexpected Player Unit damage or loss, a newly visible enemy, a new or worsened Crisis, Game Over, or the first successful EndTurn. It returns executed, rejected, and unexecuted indexes. To allow expected immediate Player Unit damage for one action, provide exact public bounds such as `"expectations":{"playerUnitHp":[{"unitId":"unit-1","minHp":20,"maxHp":25}]}`. This never disables enemy discovery, Unit loss, movement interruption, Crisis, or Game Over stops.

`status` is the process-independent resume command: run it with the same Session ID in a later AI response. There is intentionally no separate `resume` command. `new`, `status`, `play-turn`, `step`, and `load-checkpoint` return a Compact public snapshot by default: the Version, Session ID, Revision, turn/phase/Game Over state, public resources and population, every owned Unit's basic status, owned Facility/Checkpoint state, visible enemies, Crisis Summary, End Turn Forecast and production-capacity summaries, Horde warning, available action kinds, and routes to detail queries. It omits repeated fixed-map data, complete candidate lists, cost tables, facility-level capacity details, and historical Observations from ordinary responses.

The original single-action `step` command remains available for compatibility and recovery. It accepts JSON from standard input or `--input` and starts a new process for that one request:

```bash
printf '%s\n' '{"action":{"type":"EndTurn"},"decisionSummary":"No higher-priority legal action remains.","expectedRevision":0}' | \
  ./run-session.sh step --session=my-game

./run-session.sh step --session=my-game --input=next-step.json
```

The `decisionSummary` is optional. When present, it must contain 1–500 Unicode code points and should be a concise public explanation or reason code—not private chain-of-thought. `new --preferred-comment-locale=ja|en` fixes the preferred locale recorded for the Session; omission defaults to `en`. `expectedRevision` is optional for `step` and required for `preview`; use the Revision returned by the last command. A mismatch is rejected as `stale_revision` before an Action or Decision number is applied. A malformed request is rejected without consuming a Decision number. A well-formed but illegal action is recorded as a rejected Decision without changing game state or RNG; inspect the returned error and current Compact snapshot before retrying.

In addition to `play-turn`, the ten single-command interfaces are:

- `new`: create a new, non-overwriting Session
- `status`: inspect or resume the current Active Session
- `step`: apply one action plus `decisionSummary`
- `preview`: validate and project one action without changing Session state
- `play-turn`: keep one process and verified Runtime for an interactive turn, or execute a bounded finite plan
- `save-checkpoint`: create a manual Checkpoint
- `list-checkpoints`: list public Checkpoint metadata
- `load-checkpoint`: branch from a Checkpoint into a required new Session ID
- `query`: read one Revision-pinned public detail target
- `artifact`: stream the current or final public Run Artifact Package and return a small manifest

`query` does not change State, RNG, Decision numbers, or the accepted Action sequence. Its targets are `api`, `context-handoff`, `map`, `units`, `enemies`, `facilities`, `checkpoints`, `branches`, `construction`, `legal-actions`, `production-candidates`, `attack-candidates`, `population-transfers`, `worker-assignments`, `strategic-map`, `route`, `forecast`, `history`, and `full-snapshot`. Discover each target's filters and response shape through `api.queryContract`. It returns `sessionId`, `revision`, `target`, `count`, `hasMore`, `nextCursor`, and either `items` or `value`. List targets use a stable order without duplicates. A cursor is tied to its Session and Revision: never reuse it after State changes. Pages default to 100 items and accept at most 500. Use `--target`, optional `--revision`, `--cursor`, and `--page-size`; pass target filters as JSON with `--input=PATH`. History returns compact Decision records by default, including actions, events, deltas, important changes, and public hashes. Use `{"fromDecision":150,"toDecision":195,"includeSnapshots":true}` only when the duplicated before/after full Observations are genuinely needed; this opt-in reconstruction is substantially heavier.

```bash
./run-session.sh query --session=my-game --target=legal-actions --revision=0 --page-size=100
./run-session.sh query --session=my-game --target=full-snapshot --revision=0
./run-session.sh query --session=my-game --target=full-snapshot --revision=0 --out=snapshot.json
```

Use `query --out=PATH` to stream the complete query response into a new JSON file and return only small output metadata on standard output. Existing output files are rejected. Standard output also streams with backpressure when `--out` is omitted.

Checkpoint and branch example:

```bash
./run-session.sh save-checkpoint --session=my-game
./run-session.sh list-checkpoints --session=my-game
./run-session.sh load-checkpoint --session=my-game \
  --checkpoint=PASTE_RETURNED_CHECKPOINT_ID --new-session-id=my-branch
./run-session.sh status --session=my-branch
./run-session.sh query --session=my-branch --target=history --page-size=100
./run-session.sh artifact --session=my-branch --out=my-branch.nlth-artifact
```

Use the exact Checkpoint ID returned by `save-checkpoint` or `list-checkpoints`; the example ID is illustrative. Loading never rewinds or overwrites the parent Session. It creates a child Session whose lineage and public history continue from that Checkpoint. Automatic Checkpoints are created after every five completed turns by default (configurable with positive `--checkpoint-interval` on `new`), and a final Checkpoint is created at Game Over.

Session data defaults to `output/sessions`; pass the same `--root=PATH` to every command to use another root. Active state is committed after each well-formed Decision, so a later `status` continues the same Decision Log and Run Artifact. `artifact --out=PATH` exports one self-contained public Artifact ZIP without placing its full JSON on standard output; the response contains the ZIP path, schema, hash, and count. Use `--keep-directory` only when a directory is also needed. The result is stored in the Artifact stream footer. The ZIP contains `manifest.json`, streaming `artifact.ndjson`, and deduplicated public payloads. If Active data is reported corrupt or incompatible, do not edit private files and do not expect an automatic rollback: list the valid Checkpoints and explicitly create a new branch with `load-checkpoint`.

The Session directory includes a private Save Format 28 checkpoint state solely so the runtime can resume deterministically. Session/Checkpoint Schema 22 stores immutable generation data, persistent request IDs, compressed/chunked public payloads, compact Decision records, lossless patches, and hash-chain references so a long history is not repeatedly materialized in ordinary commands. v1.7.1 and earlier AI Session and Checkpoint data are not migrated; start a new v1.7.4 AI Session and retain old data for use with its old release. Do not inspect or use private state, RNG state, hidden enemies/targets, Rejected Refugee counters, exact neutral-survivor counts, Screamer radius, or non-public configuration for decisions. The public Decision Log, CLI JSON, and Artifact Schema 25.0.0 output are the fair-play record; their Decision hash chain detects accidental damage or inconsistency but is not a cryptographic authenticity guarantee against someone rewriting every file coherently.

For a quick built-in-agent smoke test from the repository checkout:

```bash
npm run sim -- --agent=balanced --games=1 --seed=1 --summary-only --out=output/ai-smoke --overwrite
```

The Player package has one runtime entry point, `run-session.sh` or `run-session.cmd`. The package workflow exercises all ten Session commands, including read-only preview, file Artifact export, Session resume, Checkpoint branching, and external public drivers for Seeds 1 and 7 with the bundled Node.js runtime. The built-in Balanced Agent and simulation CLI are development tools and remain available from a repository checkout.

## Repository development

Custom TypeScript drivers, built-in Agents, UI development, and tests run from a repository checkout. Install the locked dependencies and use the normal development commands:

```bash
npm ci
npm run session -- status --session=my-game
npm run test
```

For a checkout-side TypeScript driver, use the repository's `vite-node` command:

```powershell
npx vite-node --script path/to/your-driver.ts
```

A custom LLM player should import `createAgentGame` from `src/agent/game.ts` and interact only through the public AgentGame methods:

- `getApiInfo()`
- `reset(options?)`
- `getObservation()`
- `getLegalActions()`
- `step(action)`
- `isGameOver()`
- `getResult()`
- `getRunArtifact()`
- `getArtifactPage(options?)`

Recommended loop:

1. `getApiInfo()` to read the versioned contract and static rules
2. `reset`
3. inspect `getObservation`
4. inspect `getLegalActions`
5. choose exactly one listed legal action
6. explain the reason for the choice
7. call `step`
8. repeat until `isGameOver()` is true
9. report `getResult()` and keep `getRunArtifact()` as a public play trace for debugging

`getRunArtifact()` remains the complete public Artifact API. For a bounded read of a large trace, use `getArtifactPage({ target, offset?, pageSize?, expectedRevision? })`. The allowed targets are `manifest`, `observations`, `actions`, `events`, and `invalid-attempts`; it returns the current Revision, target, `count`, `total`, `hasMore`, `nextOffset`, and public `items`. Pages default to 100 items and cannot exceed 500. It is read-only; an old `expectedRevision` is rejected without changing the game.

## v1.6.9 tactical context

Use the current `AgentObservation` as the source of truth for conditional forecasts. It does not reveal future random draws or private state.

- Map tiles expose base terrain, road/urban overlays, effective movement cost, terrain defense, and `visibleToPlayer`. Human movement, zombies, replay, and agents share the same weighted pathfinding rules.
- Enemy arrays contain only currently visible `zombie`, `hordeZombie`, `policeZombie`, `soldierZombie`, `riotZombie`, `hunterZombie`, and `gasZombie` units. Never infer hidden enemies from missing movement or checkpoint actions: public planning treats hidden occupied hexes as empty, and execution can stop movement safely when one is encountered.
- Human Units expose `proficiency` (`recruit`, `regular`, or `veteran`), survival/kill counters, `attackChargesRemaining`, and `maxAttackCharges`. Initial Units are Regular; newly produced Police, Soldier, and Riot Police are Recruit by default. Recruit Units become Regular after five surviving Player Turns. A Regular Unit's fifth direct Zombie kill enters promotion-pending state and becomes Veteran at the next Player Turn Start; Veteran Units have two Attack Charges.
- Unit IDs are opaque stable identifiers, not a contiguous counter. Always use the exact ID returned by the current Observation, legal action, or action result; do not derive the next ID from an earlier Unit.
- Police has HP 25, Recruit Attack 6, Regular/Veteran Attack 8, Vision 5, and Movement 15. Soldier has HP 50, Recruit Attack 12, Regular/Veteran Attack 15, Vision 5, and Movement 10. Riot Police has HP 75, Recruit Attack 9, Regular/Veteran Attack 12, Movement 10, Range 1, Vision 5, and Population 10. Riot Police uses Police-family fuel and suppression rules, but its public combat Noise class is `medium` (its internal radius is not public). Use `currentFuel`, `maxFuel`, `currentMilitaryGoods`, `maxMilitaryGoods`, and the exact legal-move/attack previews rather than reconstructing costs.
- With Fuel above 0, moves use the normal Unit-type Fuel formula. With Fuel exactly 0, Police retain 3 effective MP and Soldier 2 effective MP as Emergency Movement. Legal moves identify `movementMode`, exact `effectiveMovementCost`, Fuel cost, and projected Fuel. Forest/Mountain still cost 2/3 MP, Fuel stays 0, and a surviving Unit may still Attack or Wait after moving. Supplied Units can refill Fuel at End Turn; an unsupplied Unit can use Emergency Movement again next turn.
- Police carry up to 10 Military Goods and Soldier carry up to 40. Every Human Unit has zero fixed End Turn military consumption, including airborne and transported units. After Military Factory production, supplied Units refill from national stock in Unit-ID ascending round-robin order; unsupplied Units do not refill. Remaining carried Fuel and Military Goods are lost when a Unit is destroyed.
- A distance-1 attack costs 2 Military Goods when available. At 0 or 1, Police, Soldier, and Riot Police may still attack at distance 1 using the remaining ammunition, with attack reduced to 20%, rounded up with a minimum of 1 (Regular values: 2/3/3). Soldier distance 2 requires and consumes 4; it is not legal below 4. Read `attackPreviews` for distance, cost, projected balance, effective attack, and terrain-adjusted damage. The same ammunition rules govern counterattack and interception.
- Any Unit that attacks cannot move later in that Player Turn, even if its displayed movement allowance was unused. During movement interception, the defender's counterattack consumes one of that defender's Attack Charges; re-read the returned Unit state before planning a second attack.
- Player Units, the Capital (radius 5), owned facilities, and Active checkpoints provide Ground Vision. Forest and Mountain are visible blockers that hide Hexes beyond them. A powered Civilian Drone Base provides terrain-ignoring Aerial Vision `workers × 3`, up to 15; its observation uses `visionMode: aerial`. Use Core-projected visibility and never reconstruct hidden lines.
- Standard fixed Waves occur at Turns10/20/35/50/70 with1/2/1/3/4 directions, fixed Horde5/3/8/5/8, variant slots5/8/11/11/12, and per-direction totals10/11/19/16/20. Weights are Normal40/Police10/Soldier10/Riot5/Hunter15/Gas15/Screamer5. Every normal result, including rejected-refugee bonus slots, becomes Horde. Riot retains its one-per-direction cap; Hunter/Gas are unlimited. Warning Lead is2 turns and exposes only slot counts and possible types. Never infer hidden draws, directions or Spawn IDs.
- Recon costs 5 population, has HP 25, MP 10, Vision 10, Range 6, Recruit Attack 9 and Regular/Veteran Attack 12. It carries Fuel 44 and Military Goods 40, pays zero fixed Military Goods upkeep and 6 per attack at every range, cannot attack during a Military Goods shortage, emits only medium combat Noise, and reanimates as a Soldier Zombie. Produce it at the capital or Army Base.
- Screamer Zombie has HP 15, Attack 10, MP 3, Vision 2 and Range 1. The first time it sees Human population—or immediately when a spawned Screamer inherits or receives a visible population target—it emits qualitative `extraLarge` Noise and a public scream event. Exact source, position and radius are private; do not infer them from reactions.
- Every initially neutral permanent Facility except the empty Nuclear Power Plant starts with a deterministic 1–10 survivors, capped by capacity and derived independently from gameplay RNG. Capturing it through Turn 10 rescues the displayed count into the player population; the tenth `EndTurn` resolves expiry after refugee processing and before infection. Public observations expose only a visible qualitative `possible` or `lost` status until rescue reveals the count.
- Checkpoint policy `deny` rejects new arrivals immediately but continues to process people who were already waiting under their grandfathered policy. Waiting-environment infection uses the public crowding/health projection (at most 12% per waiting person per turn); new indirect infections have the documented spread grace. Without an Active post, the retained branch policy does not prevent unmanaged Pass Through. Read `managed`, `activeCheckpointId`, `latestPublicFlow` and grandfathering fields; exact private counters are not decision inputs.
- Normal movement Fuel is twice the existing Hex-count table. Police and Riot Police carry 24 Fuel and 10 Military Goods and pay 2 Military Goods for a range-1 attack. Soldier carries 44 Fuel and 40 Military Goods and pays 2 at range 1 or 4 at range 2. A range-1 shortage attack may consume the remaining 0 or 1 Military Good and deals 20% attack, minimum 1; Recon has no shortage attack. Natural recovery is 5% after combat and 10% after rest, rounded up.
- A new game starts with exactly 50 Zombies: 40 Normal, 4 Hunter, 4 Gas, and 2 Screamer, placed deterministically from the seed. Hunters start at least 20 hexes from the Capital; Gas starts at least 9 hexes from the Capital. Neither type occupies a Reserve, permanent Facility, Human Unit, or another initial Zombie. A Hunter has HP 20, Attack 15, weighted Movement 15, Range 1, Vision 5, and one Attack Charge. It uses the same Normal Zombie target priority and Noise behavior as Police/Soldier/Riot Zombies; it has no privileged Capital target or terrain-ignoring movement.
- Normal Zombies have HP 15; Horde Zombies have HP 40 and four shared Attack Charges; Police/Soldier/Riot/Hunter Zombies each have one; Gas Zombies have HP 35, Attack 5, Movement 3, Range 1, Vision 3, and one Attack Charge. A Horde Zombie can use its remaining Charge for further legal active attacks after resolution of the first, but may move only once and never moves again after attacking. Counterattack and interception consume the same Charge pool.
- Every Zombie type stops when its route first reaches a living Player Unit, including when it starts adjacent, then can attack an adjacent Player Unit when its normal attack conditions hold. Gas Zombie death causes one explosion over the six adjacent Hexes: each affected ground Human takes base damage 30 and each Zombie base damage 15, with terrain defense applied; airborne helicopters and transported infantry are excluded. Each affected Facility/Checkpoint converts up to 30 healthy people to infected population. Chain explosions resolve from stable Unit IDs after the current explosion's direct effects.
- `gasExplosion` appears only when the currently previewed attack is lethal. A safe two-step tactic may first use a nonlethal attack, read the committed result, then preview the weakened Gas Zombie again before deciding whether to detonate it. Never carry an old Gas preview across a committed action.
- Army Base is one seeded neutral permanent Facility with 1–10 deterministic survivors, zero infection, and 40 dedicated Military Goods. It provides Ground Vision radius 1 unstaffed or 5 with workers. Capturing it through Turn 10 while survivors remain grants one free Regular Soldier with Fuel 44 and carried Military Goods 40, once per game, without power or resource cost. Its normal Soldier recruitment uses eligible city population and national resources, never Army Base workers. An unowned base can spend its survivors as interceptions; an owned staffed base can intercept at range 2 with Attack 10, two dedicated Military Goods, and up to one interception per healthy worker each Zombie Phase. Each actual interception emits Radius 8 Noise.
- The first capture of a neutral permanent Facility grants its v1.6.0 reward immediately even outside Supply: City gives Food/Civilian Goods/Fuel 100 each, Civilian Factory gives Civilian Goods 100, Military Factory gives Military Goods 100, Army Base gives Food and Military Goods 100 each, and Farm gives Food and Fuel 100 each. These rewards stack with the timely Army Base Unit reward and never repeat after recapture, recovery, Save, or Load.
- Fixed maps select one of four Oil Field candidates independently and deterministically for each map seed; random maps place the one Oil Field through the inland generator. The national Refinery Allowance starts at 2,000; each healthy worker at the operating Oil Field adds 100 permanent credits during EndTurn, and each Refinery spends one credit per Fuel produced. Oil Fields use no power or Fuel and produce no stored resource directly. Same-turn Oil credit can fund later Refinery production but cannot retroactively fund that turn's earlier power generation.
- A fallen facility or checkpoint converts each 5 actually infected people into one Normal Zombie, up to 6 per resolution, using only empty passable adjacent Hexes. Unconverted infection remains at permanent sites, constructible remnants die when removed, and Wind Power Plants never create infected population. Generated Zombies occupy their Hex immediately, can trigger FIFO site chains, and wait until the next Zombie phase to act normally.
- `importantSiteEvents` contains the latest 50 public infection/fall/spawn/chain facts even for off-screen sites. Site IDs, types, site coordinates, infected-at-fall, requested/actual counts, remaining infection, and chain origin are public; generated Zombie IDs, exact Spawn Hexes, targets, and hidden reaction details are not.
- There is no game-rule turn limit. Victory requires Final Pending = 0 and no living member of the Final roster on the map. Non-Final Zombies and infection do not block victory; immediate defeat still takes priority.

- A surviving supplied unit recovers at the next player-turn start. Combat, counterattack, interception, automatic infection suppression, or an IFV overrun uses the configured 5% combat rate. Ground units that only move, wait, or take no action use the 10% rest rate. Helicopter movement/takeoff/landing uses the 5% class and recovery requires landing before the recovery check. Out of supply, airborne helicopters and transported units recover 0%. Amounts are rounded up and capped at missing HP. The observation reports the class, rate, base amount, timing, and survival/supply conditions.
- A Police, Riot Police, or Soldier unit stationed at an infected location contains internal spread regardless of its carried Military Goods. Automatic suppression can use every remaining Attack Charge that can pay its Military Goods cost. Police/Riot suppression has no civilian damage; Soldier suppression is stronger but inflicts civilian damage at 50% of suppressed infection. Treat that population cost as part of the EndTurn decision. `endTurnRisk` summarizes ready Units, remaining charges, legal attacks, and uncontained sites without changing legality or state.
- Use `baseRange`, `effectiveRange`, attack previews, and shortage reasons rather than assuming a unit's range. Soldier distance 2 is available only while it can pay 4 Military Goods; the removed global `militarySupplyAvailable` state is not part of the current API.
- Operational Wind produces 15 Electricity without Fuel and emits one Radius 8 Noise pulse before the Zombie target snapshot, even outside Supply. Wind is never a Visible Population target. Building/disabled/recovering Wind produces neither power nor Noise. Wave Capital Anchors take priority over Wind Noise.
- `BuildConstructibleFacility` creates Simple Farm (Civilian Goods 50), Civilian Drone Base (50), Temporary Housing (50), Wind Power Plant (150), or Relief Supply Center (50) on a Core-listed, currently visible, supplied, empty Plain Hex without road, entrance, reserve, facility, checkpoint, barbed wire, Player Unit, or visible Zombie. Unseen destinations return `constructible_not_visible` regardless of hidden walls or enemies. Construction completes next Player Turn. Read Core candidates for legality.
- Simple Farm has Power Mode `none`, Worker Capacity 10, and produces Food 5 per worker without Electricity. Its player-build count is unlimited; terrain, occupation, visibility, supply and costs still apply. Civilian Drone Base has Power Mode `required`, needs 10 Electricity, and provides Vision 3 per worker when powered. Its construction cap counts current constructed bases, including those being built: two on the standard four-branch map. There is no initial Drone Base among the 28 permanent facilities. It is not a lifetime cap; removal/destruction frees a construction slot. Both preserve existing workers/functions outside Supply, but cannot gain workers there.
- Power demand is Capital/City 20, Civilian Factory 30, Military Factory 40, Refinery 20, and Housing 10. Allocation order is Capital/City, occupied Housing, existing production tiers through Army Base reservation, then empty Housing. Power Plants have 15 capacity per worker and consume turn-start Fuel 2 per actual Electricity 5 not supplied by Wind.
- Same-turn Food, Civilian Goods, and Military Goods production can pay same-turn maintenance. Same-turn output cannot become another production process's input. Increasing Civilian Goods production may release existing turn-start stock from the civilian-maintenance reservation to Military Factory input, but turn-start stock 0 still means no Military Factory input.
- A newly supplied required-power Facility can still report `power_unavailable` / `not_applicable` in the current Player phase because Supply expansion does not rerun the already-established economy allocation. Recheck after the next EndTurn/Player Turn transition; do not interpret the interim value as a permanent Supply failure.
- Worker assignment and Unit recruitment draw city residents in the fixed turn-start supply order: healthy population descending, then Facility ID ascending for ties. The order is not Capital-first and is not recomputed after each same-turn action.
- Read `startingStock`, `projectedProduction`, `maintenanceRequired`, `endingStock`, and maintenance `shortage`. Fuel projection separately exposes Wind supply, Power Fuel, Unit refill demand/allocation, Refinery production, and ending stock. `strategicForecast` is the shared Core projection for resource dependency, single-point-of-failure, and Guaranteed Defeat warnings; prioritize a legal domestic remedy over combat when defeat is avoidable.
- Checkpoint observations show the role (`active`, `standby`, `dormant`, `remnant`, `ruined`, or `abandoned`), branch-owned policy and `currentPolicyTurns`, queue total/throughput/arrival ranges/Queue Pressure, and queue state. Core-generated `observation.checkpointPositionCandidates` is a top-level Full Snapshot field, not a field inside each checkpoint or branch. In the Session CLI, retrieve these candidates with `query --target=construction`; `query --target=checkpoints` lists existing posts. Build and relocation require the target and every branch road Hex from the capital side through it to be in current Player Vision; Facility Hexes are never valid, and each branch allows five prepared Active + Standby posts. Candidates include projected radius, supply deltas, and newly buildable Hexes. Read `legal` and `reasonCode` instead of reconstructing rules; `fallbackAvailable` is structural only and hidden enemies never make a candidate illegal or appear through candidate differences. Healthy Queue population consumes maintenance but does not contribute to city overcrowding.
- A listed `TurnAwayCheckpointRefugees` action may remove a legal number of waiting refugees. The direction/policy rejection counters, exact future bonus count, and reset state are private: treat the future Horde effect as a qualitative risk only. Every Checkpoint Build and Relocate costs 25 Civilian Goods; there is no first-build discount. The four initial posts do not consume a Build action or resources.
- `DecommissionConstructibleFacility` removes an eligible empty Drone Base (refund 25), Relief Supply Center (refund 25), or Temporary Housing (refund 0), including outside Supply. It never removes Simple Farm or Wind.
- Human-involved normal combat and Horde Zombie movement emit common public Noise events after their respective resolution. Police publishes `medium`, Riot Police `medium`, Soldier `large`, and Horde movement uses a fixed Radius 8 that is described as a rule rather than exposed as hidden target data. Nearby fallen permanent sites with at least 5 infected may respawn Zombies and start immediate FIFO chains. Do not infer or seek an exact Human Noise Radius, affected Zombie IDs/counts, Spawn Hexes, or Zombie Noise Target memory; those remain verification-only.

There is no public `SuppressInfection` action. Infection response is resolved by the engine at End Turn, so select a listed movement, attack, wait, domestic, checkpoint, or End Turn action instead.

`crisisSummary` is a deterministic index of public facts, ordered by `critical`, `warning`, and `advisory`. It includes reason codes for capital/site infection, checkpoint infection, supply risk, Horde warnings, guaranteed resource defeat, and recent public losses. Treat it as a reminder: it never reveals hidden enemies or future draws and never changes legal actions. Military Goods runway uses only nationally refillable in-Supply Unit demand; an out-of-Supply deficit is reported separately as supply-disconnected. Civilian Goods factory-input inability is not a civilian-maintenance shortage. `endTurnRisk` is likewise a decision aid for the current observation only. In Session output, every alert's `sourceRevision` is the Session revision that produced that response, including status, query, history snapshots, and play-turn results.

When using the Session CLI, each `step` response also contains `stateDelta`, a public-only summary of newly infected/ruined sites, newly spotted or publicly lost enemies, Unit HP/supply changes, and Checkpoint role changes since the previous Decision. Ordinary `AgentObservation` and Human UI responses do not contain this Session-only field.

## v1.6.9 Wave and housing decisions

- Each scheduled Wave freezes its roster on schedule, consumes the participating directions' rejection counters, and starts even with zero free Spawn slots. Each direction has a dedicated 22-Hex zone. Pending Waves spawn oldest first as slots become available; newly spawned Units act from the next Zombie Phase.
- Read `baseWaveUnitCount`, `committedWaveUnitCount`, `spawnedSoFar`, and `pendingCount`, plus public direction/group/kind. `horde_wave_started` and `horde_spawn_batch` are separate events. Exact type composition, private counters, anchors, and hidden positions remain private.
- Rejected Bonus uses the same weighted table and shared per-direction caps as base slots. After the Final roster freezes, natural refugee arrivals stop, existing queues continue, and further rejection cannot increase the Horde Bonus.
- All Zombie types avoid passing through other Zombies. Targeted blocked Zombies may take deterministic closer or equal-distance fallback routes; immediate sideways backtracking is prohibited. Scheduled non-Horde Zombies retain a Capital Anchor below Visible Population and above Noise. An empty owned Capital still falls immediately on Zombie occupation. Soldier Zombie Attack is 10 for every origin.
- Temporary Housing has hard capacity 10 (healthy plus infected), Vision 1, no recruitment hub or output, and no build limit. Its healthy residents contribute to the supplied population pool. Cities receive refugees before Housing; overflow goes only to eligible normal Cities. Manual transfers and automatic reception cannot exceed Housing capacity. Disconnected Housing retains residents, capacity, Vision, and defeat population but cannot receive refugees, transfer population, or contribute recruits.
- Each occupied unpowered Housing adds 1% of normal Food and Civilian Goods maintenance. Sum the count before rounding each resource once. This is independent of overcrowding. Read `strategicForecast.nextTurnPenalties` and separate crisis reasons for the deterministic next-turn projection, including certain Housing/Wind completion; future RNG is excluded.
- Built Wind is limited to twice the number of road branches (8 on the fixed four-branch map), excluding initial Wind. Empty Housing disappears on Zombie occupation; Wind instead follows its disabled/recovery rules.

## Fair-play boundary

The AI player should not use `GameEngine.getState()`, `AgentGameAdapter.getDebugState()`, save internals, hidden future random values, or other non-public implementation details to make decisions. Those exist for development and diagnostics, not as player-visible information.

The intended information boundary is the same one used by the built-in Agent platform and Human UI: public Observation plus currently legal actions. App `1.7.4` uses Game Rules `21.0.0`, Agent/Observation/Browser Bridge API `26.0.0`, Random/Fixed Maps `inland-51x51-v1`/`fixed-51x51-v9`, Save Format `28`, Artifact Schema `25.0.0`, Checkpoint/Session Schema `22.0.0`, Play-turn Protocol `1.3.0`, Balanced Agent `15.0.0`, and Random Agent `10.0.0`. Artifact Schema 25.0.0 packages public Wave/Warning/Site Event, Screamer/Army Base/Oil Field state, production-capacity and support-headroom state, Metrics, a lossless public Decision Log, request identity, and lineage without private Checkpoint state. v1.7.1 and earlier Sessions, Checkpoints and ZIP artifacts, and v1.7.0 and earlier normal Saves, are rejected without modifying them. Normal v1.7.1 Save migration is the explicit exception described above.

## Package layout

A generated package has this general structure:

```text
nowhere-left-to-hide-ai-<version>-<commit>-<platform>/
├─ PLAY_WITH_AI.md
├─ LICENSE
├─ THIRD_PARTY_NOTICES
├─ ASSETS_LICENSE.md
├─ BUILD_INFO.txt
├─ PORTABLE_PACKAGE.json
├─ session-cli.mjs       # pre-bundled Session CLI
├─ run-session.sh        # Linux package (or run-session.cmd on Windows)
└─ runtime/
   ├─ identity.env       # Linux package (or identity.cmd on Windows)
   └─ node/node           # standalone bundled Node executable
```

The Player package intentionally has no `package.json`, `node_modules`, source tree, development launcher, or board runtime assets. Use a repository checkout for custom TypeScript drivers, built-in Agent development, UI work, and tests.

The package is tied to a specific Git commit. `BUILD_INFO.txt` records the app version, commit SHA, and bundled Node.js version so a playthrough can be reproduced against the correct source revision.

## v1.6.9 parameter queries and ZIP spectator

Read `status.observation.forecastSummary.endTurn.maintenancePopulation` and `maintenanceBreakdown` for healthy city/housing residents, production/base workers, unit personnel, and waiting/screening/approved upkeep. Facility queries expose production, inputs, stopping reasons, and `recovery` conditions separately. Attack previews expose visible Gas chains; they do not estimate hidden entities, reanimation/site-spawn consequences, or the later enemy phase. Turn Away affects waiting people only; its future Wave risk is qualitative.

```bash
./run-session.sh query --session=example --target=population-transfers --revision=12
./run-session.sh step --session=example --input=transfer.json
```

`transfer.json` (use IDs, bounds, and Revision returned by your own query):

```json
{"action":{"type":"TransferPopulation","fromFacilityId":"capital","toFacilityId":"city-1","people":7},"decisionSummary":"Move seven residents to the secured city.","expectedRevision":12}
```

The list of legal actions is finite and does not enumerate every legal integer. `population-transfers` returns `min`, `max`, `legal`, `reason`, and per-item `revision`. A null range means the pair is currently ineligible. Core validates the submitted count again. An old Revision is rejected before recording a Decision. Use `construction` filters (`facilityType`, `legalOnly`, `inSupply`, `reasonCode`, `q`, `r`) and pagination instead of assuming that a truncated list is complete.

`artifact` exports one ZIP by default. `--out=PATH.zip` uses that exact path; another suffix receives `.zip`. `--keep-directory` additionally retains the directory at the ZIP path without its final `.zip`. `artifactPath` and `replayZipPath` both identify the completed ZIP; `artifactDirectoryPath` is null unless explicitly retained. The manifest contains relative entries and content hashes, not host paths. Failures retain a `.partial` file and never report success or overwrite existing data. The ZIP includes public ancestry, fixed map and explicit roads, comments, results, and verified payload references; it excludes private checkpoint state. Open **AIリプレイ観戦 / Watch AI replay** from the game title and select this ZIP locally. The viewer starts paused before the first Decision, supports 0.5/1/2/4× playback, previous/next Decision, exact-turn seeking, and stops at the end. Comments use Unicode code points: `min(8, max(3, ceil(length/20)))` seconds; absent comments skip directly to the one-second result phase. Logs retain 100 visited Decisions; older Decisions remain seekable.

The spectator does not resume a Session or touch normal autosave. It supports v1.6.9 public packages with different viewer Build IDs, while executable replay/resume retains strict build checks. v1.6.8 and older versions, unsafe paths, bad hashes, missing payloads, corrupt ZIP entries and incompatible maps are rejected. Use the exported ZIP: its NDJSON stream must be stored, not recompressed. ZIP64/multivolume/encrypted archives are unsupported. Limits are 64 MiB per logical payload, 4 MiB per Decision line, 32 MiB ZIP directory, and one million Decisions; snapshot cache is bounded to 16 MiB. A total ZIP size over 50 MB is not by itself an error. Payload parsing and rendering still require browser working memory; cancel and choose another file if loading cannot complete. Physical phone memory and 512 MiB endurance are separate measurements, not universal guarantees.

## v1.6.9 decision checklist (Linux and Windows)

Keep the complete Compact response from `status` and every `play-turn` result. Do not print only resources and unit HP: that drops the reasons needed to operate the economy. Review all of these on every decision:

- `observation.forecastSummary.endTurn`: maintenance population, basic/overcrowding/housing-outage maintenance and resource ending stocks.
- `observation.availableCityPopulation`: presently eligible turn-start city residents, distinct from total population.
- `observation.supportHeadroom`: additional people-equivalent supportable by the current public Food and Civilian Goods forecast, with its limiting resource(s). Review this before assigning workers, recruiting, accepting overflow, or building Housing.
- `observation.roadBranches`: all four branches, `managed`, active checkpoint (or null), policy, next arrival, arrivals ended, and dated `latestPublicFlow`, and `currentQueue`. Compare `stateDelta.branchFlowChanges` for queue changes between committed revisions. These events are recent results, not cumulative totals or forecasts. An unmanaged branch uses pass-through. Strict screening and a waiting queue do not mean zero inflow or zero maintenance. Turn Away applies only to waiting people.
- `observation.productionStops`: up to eight owned Facilities whose production is stopped, with stop reasons, power allocation reasons and output. Zero-worker Wind is intentionally excluded because Wind needs no workers. `omitted` explicitly counts omitted entries; query facilities for all details at the same revision. A zero-worker alert reports the Facility's full stopped Worker Capacity (for example, 10 for Simple Farm), not merely one worker.
- `stateDelta.facilityChanges` and public `events`: compare only the preceding committed revision. Reason labels derived from state are distinguished from associated observed events. `status`/`new` do not invent changes.
- `stopReason`, rejected action, `unexecuted` indexes and returned revision: a finite plan's unexecuted actions have not happened.

Use the same requests on both platforms (`./run-session.sh` on Linux, `.\run-session.cmd` on Windows). In an open play-turn process:

```json
{"type":"query","target":"worker-assignments","expectedRevision":0,"pageSize":100}
{"type":"query","target":"population-transfers","expectedRevision":0,"pageSize":100}
{"type":"query","target":"facilities","expectedRevision":0,"pageSize":100}
{"type":"query","target":"units","expectedRevision":0,"pageSize":100}
{"type":"query","target":"construction","expectedRevision":0,"filters":{"facilityType":"barbedWire","legalOnly":true},"pageSize":100}
```

Substitute the actual returned revision. Worker queries separate the target facility reason from each city source's healthy and currently available population. Transfer queries return separate `fromReason` and `toReason`; `ineligible_city` does not ban city transfers in general. Legal integer amounts between min and max are accepted even when absent from the finite legal-action examples.

Read the unit's `attackPreviews[].gasExplosion`, including friendly damage and projected deaths, before shooting Gas. For a Human standing on wire, `conditionalIncomingCombat` shows independent attacks from currently visible enemies. `conditionalCounterattack` reports wall damage, remaining wall HP, penetration and Human HP separately; it is conditional on survival and counterattack eligibility, not a prediction of the next enemy phase.

`BuildBarbedWire` takes `position: {q,r}` and costs Civilian Goods 5, Military Goods 5 and one action. HP is 20, Human entry costs 5 MP (ordinary per-hex Fuel), and Zombies spend attack charges to breach. Excess normal-combat damage penetrates and then receives Human terrain defense. Gas bypasses walls. Walls give no vision, supply or maintenance and cannot be repaired or removed. Each new or existing living wall may have at most two adjacent living walls; rings are allowed and there is no capital-relative radial restriction. Construction requires visibility of the candidate, its neighbors, and neighbors of adjacent living walls. A generic visibility refusal does not imply a hidden enemy or hidden wall.

Only current visible walls are public. Version 1.7.0 and older saves, checkpoints, sessions and artifacts are rejected without migration or rewriting old autosaves.

A Human killed by Gas or other non-combat damage still reanimates on its original Hex. If wire survives there, only that spawn is allowed inside it (`spawnedInsideBarbedWire`); after leaving, the Zombie cannot re-enter intact wire. Gas does not reduce the wall HP.

### Checkpoint supply: radius measured from the capital

Supply starts within Hex distance 5 of the capital in every direction. Each Active checkpoint sets its branch sector radius to `max(initialSupplyRadius, distance(capital, activeCheckpoint))`. A tile belongs to its nearest main-road branch sector(s); a shared boundary is supplied if any of its sectors reaches it. The radius is measured from the capital, not from the checkpoint. Standby/Dormant/Remnant/Ruined/Abandoned posts do not extend supply. `providesSupply: true` means an Active supply role, not that this post added any new coverage.

Example: capital (25,25), east Active (30,25) means radius 5 → 5. A hypothetical facility at (31,24) and road (31,25) are at capital distance 6 and remain outside supply despite being adjacent to the checkpoint. Advancing the east Active to a legal distance-6 position extends that sector to radius 6. Reconnoitre the target and the entire capital-side branch road first, then check candidate legality. With an existing Active, forward expansion uses `RelocateCheckpoint`; a second `BuildCheckpoint` is a rear Standby and does not extend supply.

For Session CLI candidate discovery, write `{"branchId":"east","actionType":"RelocateCheckpoint"}` to a filters file and run:

```sh
node tools/session-cli.mjs query --session=YOUR_SESSION --root=YOUR_ROOT --target=construction --revision=CURRENT_REVISION --input=checkpoint-filters.json
```

Use the launcher supplied by your Portable package in place of `node tools/session-cli.mjs` when applicable. `--input` contains the filter object itself. Read `legal`, `reasonCode`, `currentBranchRadius`, `projectedBranchRadius`, `newlySuppliedHexCount`, `newlySuppliedFacilityIds`, and the corresponding losses. Only legal candidates carry an actionable projection. Illegal candidates report the unchanged current radius and zero deltas; this does not mean forward expansion is impossible after the stated blocker is resolved. Follow pagination; do not filter by current `inSupply: true` when looking for forward expansion.

Compact checkpoints and the `checkpoints` query expose `supplyExplanation`, including current branch radius and a revision-pinned `candidateQuery`. Accepted construction, relocation and role changes report actual before/after radius and newly supplied/unsupplied Hex and facility counts in `importantChanges.items[].consequences`, including `supply_coverage_unchanged` when nothing was gained or lost. These coverage counts describe the whole decision; they are not additional independent gains to sum across posts.

砲撃の緊急評価では、感染による人口喪失と死亡を区別します。公開Observationの `siteFallRules` は陥落時のZombie生成人数・上限を返します。組み込みAIはこの公開値から砲撃しない場合の死亡人数下限を計算し、砲撃後の死亡人数上限がそれを下回る場合だけ死亡条件を満たすと評価します。評価不能な連鎖・代替対処は安全とは扱いません。

## Retained v1.6.7 movement, relief conversion and diagnostics

Units expose a bounded `movementSummary`, not `fuelCostByLegalMove`. `legalMoveCount` counts public legal actions, not guaranteed arrivals. `rangeUpperBound` is an estimate, not a safe route. Infantry pay by entered-Hex tiers; artillery and helicopters pay by effective MP. Zero-Fuel ground emergency movement is distinct from unavailable movement; landed helicopters, cargo and deployed artillery cannot move.

After choosing a destination, use `query` target `route` with `moverUnitId` and `destination: {kind: "coordinate", position: {q: 25, r: 24}}`, then Move Preview at the same revision. For all legal Move candidates, paginate `legal-actions`. Route separates full-path planned Fuel from public interception / exhaustion preview, never predicts hidden contacts, and returns at most one closer uninterrupted alternative for an unreachable destination. Fuel 1–4 helicopter moves remain legal but enter one Hex and trigger emergency landing. Never treat nonnegative remaining Fuel as guaranteed arrival.

Relief Supply Centers cost CG50 and one action, complete next turn with 0 workers, hold up to 5 workers, require 5 power, and convert Food20 to CG5 per operating worker. Construction count is unlimited. Completed centers provide Ground Vision1 even with power OFF or outside Supply. They are not recruitment/refugee hubs. To decommission, remove all healthy and infected population; building or zombie-occupied centers cannot be removed. A legal removal takes one action and refunds floor(build cost / 2), normally CG25, including outside Supply or with power OFF.

Conversion input comes only from opening stock after reserving population maintenance minus feasible higher-priority production: `max(0, F - max(0, M - P))`. Allocate integer workers in construction order; OFF, ineligible and unpowered centers consume no Food. Same-turn farm Food cannot be directly converted and same-turn relief CG cannot be directly fed to a Military Factory. Powered output can satisfy maintenance. Priority is Capital/City, occupied Housing, Farm/Civilian Factory, Relief Center, Military Factory, Refinery, Drone Base, production reservations, empty Housing.

Every Human Unit has zero fixed Military Goods upkeep, including aircraft and cargo. Military Factories convert CG10 to MG3 per worker (30 workers: CG300 to MG90). Explicit ammunition actions and normal refills remain. Empty wire destruction stops the breaching zombie for the current phase; followers can pass and unused attack charges remain available. Checkpoint supply blockers exclude the capital's fixed initial supply area, but an enemy on the destination still blocks. Unit IDs are never reused after death or save/load.

The AI Play / Watch diagnostics separately show registration, self-test, session lifecycle, read-only smoke, build/adapter versions and host discovery. All nine async registrations must fulfill. `getTools` checks only this window's `nlth_` tools; `executeTool` smoke checks the active context without taking an action. An unavailable API is not a passed test. Page self-test success does not prove host tool discovery; do not attribute an unverified discovery failure to a particular client/account/model setting.
