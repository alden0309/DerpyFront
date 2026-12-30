// DTD: Florida Man headlines, made from what just happened to you: on the
// hospital and arrest screens (and, later, in the newspaper boxes).

export type HeadlineCause =
  | "shot"
  | "bled"
  | "busted"
  | "ko"
  | "crash"
  | "drowned";

export interface HeadlineContext {
  place: string;
  car: string | null;
  money: number;
  stars: number;
}

const T: Record<HeadlineCause, string[]> = {
  shot: [
    "Florida Man Shot in {place}, Asks Paramedics If They Validate Parking",
    "Florida Man Hospitalized After {place} Shootout; Says He Was 'Just Getting a Sub'",
    "Florida Man Survives Gunfight, Complains Mostly About the Humidity",
  ],
  bled: [
    "Florida Man Gives Up in {place}, Describes Ambulance Ride as 'Best Part of the Day'",
    "Florida Man Rushed to Hospital, Leaves Review: 'Four Stars, Waiting Room Cold'",
  ],
  busted: [
    "Florida Man Arrested in {place} After {stars}-Star Chase; Blames I-4 Construction",
    "Florida Man Busted, Tells Officers the {car} 'Was Already Running'",
    "Florida Man Arrested, Asks If Mugshot Can Be Retaken 'From the Left'",
    "Police Catch Florida Man in {place}; He Asks Them to Honk at a Toll Gantry on the Way",
  ],
  ko: [
    "Florida Man Wakes Up in {place} ${money} Lighter, Says He 'Feels Refreshed'",
    "Florida Man Knocked Out in {place}, Wakes to Find Lizard on His Face",
  ],
  crash: [
    "Florida Man Crashes {car} in {place}, Insists Road 'Moved First'",
    "Florida Man Totals {car}, Asks if Insurance Covers 'Vibes'",
  ],
  drowned: [
    "Florida Man Drives Into Lake in {place}, Says GPS 'Seemed Confident'",
    "Florida Man Pulled From Lake, Waves at Gator on the Way Out",
  ],
};

export function headline(
  cause: HeadlineCause,
  ctx: HeadlineContext,
  r = Math.random(),
): string {
  const list = T[cause];
  let s = list[Math.floor(r * list.length) % list.length];
  s = s
    .replace("{place}", ctx.place || "Orlando")
    .replace("{car}", ctx.car ?? "Golf Cart")
    .replace("{money}", String(ctx.money))
    .replace("{stars}", String(Math.max(1, ctx.stars)));
  return s;
}
