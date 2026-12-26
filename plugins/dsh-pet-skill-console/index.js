/**
 * Host half of the Big Fish Control × Skill Radar bundle.
 *
 * The Client module owns everything the page renders. It reads the dsh-pet
 * configuration through dsh-pet's existing HTTP routes (the same read/write
 * path its own UI uses) and reads the current session's Skill catalog through
 * the existing `skills/list` Remote. This bundle therefore needs no Host
 * service, no own data store and no background work.
 */
export function apply() {}
