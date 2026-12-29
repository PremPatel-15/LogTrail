import { Field, Pick } from "../../../shared/components/ui";

 type TripFormProps = { busy: boolean; lists: any; active: (name: string) => any[]; km?: number; setDirty: (value: boolean) => void; setKm: (value: number | undefined) => void; safe: (work: () => Promise<unknown>) => void; say: (message: string) => void; };

export default function TripForm({ busy, lists, active, km, setDirty, setKm, safe, say }: TripFormProps) {
 return (
<form
                        className="panel grid"
                        onInput={(e) => {
                            const d = new FormData(e.currentTarget);
                            const a = d.get("starting_km");
                            const b = d.get("ending_km");

                            const end = e.currentTarget.elements.namedItem(
                                "ending_km",
                            ) as HTMLInputElement;

                            end.setCustomValidity(
                                a && b && +b < +a
                                    ? "Ending KM is below starting KM"
                                    : "",
                            );

                            setDirty(true);

                            setKm(
                                a && b
                                    ? Math.round((+b - +a) * 10) / 10
                                    : undefined,
                            );
                        }}
                        onSubmit={(e) => {
                            const v = values(e);
                            const form = e.currentTarget;

                            safe(async () => {
                                const t = await call("/api/trips", {
                                    ...v,
                                    starting_km: +v.starting_km,
                                    ending_km: +v.ending_km,
                                });

                                form.reset();
                                setDirty(false);
                                setKm(undefined);
                                say(`Trip saved: ${t.total_km} KM`);
                            });
                        }}
                    >
                        <Field
                            text="Travel date"
                            name="travel_date"
                            type="date"
                        />

                        <Pick
                            text="Vehicle"
                            name="vehicle_id"
                            list={active("vehicles")}
                        />

                        <Pick
                            text="Traveller"
                            name="employee_id"
                            list={active("employees")}
                        />

                        <Field
                            text="Starting location"
                            name="starting_location"
                        />

                        <Pick
                            text="Destination"
                            name="destination_id"
                            list={active("destinations")}
                        />

                        <Field
                            text="Destination details (required for Other)"
                            name="destination_details"
                            required={false}
                        />

                        <Field
                            text="Starting odometer (KM)"
                            name="starting_km"
                            type="number"
                            min="0"
                            step="0.1"
                        />

                        <Field
                            text="Ending odometer (KM)"
                            name="ending_km"
                            type="number"
                            min="0"
                            step="0.1"
                        />

                        <Field
                            text="Total KM (calculated)"
                            readOnly
                            required={false}
                            value={km ?? ""}
                        />

                        <Field text="Journey purpose" name="reason" />

                        <button disabled={busy}>
                            {busy ? "Saving…" : "Save trip"}
                        </button>
                    </form>
 );
}
