import type { FormEvent } from "react";
import { Field, Pick } from "../../../shared/components/ui";

type TripFormProps = {
    busy: boolean;
    active: (name: string) => any[];
    km?: number;
    setDirty: (value: boolean) => void;
    setKm: (value: number | undefined) => void;
    safe: (work: () => Promise<unknown>) => void;
    say: (message: string) => void;
    call: (path: string, body?: object, method?: string) => Promise<any>;
};

const values = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
};

export default function TripForm({ busy, active, km, setDirty, setKm, safe, say, call }: TripFormProps) {
    return (
        <form
            className="panel grid"
            onInput={(event) => {
                const data = new FormData(event.currentTarget);
                const start = data.get("starting_km");
                const endValue = data.get("ending_km");
                const end = event.currentTarget.elements.namedItem("ending_km") as HTMLInputElement;
                end.setCustomValidity(start && endValue && +endValue < +start ? "Ending KM is below starting KM" : "");
                setDirty(true);
                setKm(start && endValue ? Math.round((+endValue - +start) * 10) / 10 : undefined);
            }}
            onSubmit={(event) => {
                const formValues = values(event);
                const form = event.currentTarget;
                safe(async () => {
                    const trip = await call("/api/trips", {
                        ...formValues,
                        starting_km: +formValues.starting_km,
                        ending_km: +formValues.ending_km,
                    });
                    form.reset();
                    setDirty(false);
                    setKm(undefined);
                    say(`Trip saved: ${trip.total_km} KM`);
                });
            }}
        >
            <Field text="Travel date" name="travel_date" type="date" defaultValue={new Date().toLocaleDateString("en-CA")} />
            <Pick text="Vehicle" name="vehicle_id" list={active("vehicles")} />
            <Pick text="Employee" name="employee_id" list={active("employees")} />
            <Pick text="Accompanying senior (optional)" name="accompanying_employee_id" all="No accompanying senior" list={active("employees")} required={false} />
            <Field text="Starting location" name="starting_location" />
            <Pick text="Destination" name="destination_id" list={active("destinations")} />
            <Field text="Destination details (required for Other)" name="destination_details" required={false} />
            <Field text="Starting odometer (KM)" name="starting_km" type="number" min="0" step="0.1" />
            <Field text="Ending odometer (KM)" name="ending_km" type="number" min="0" step="0.1" />
            <Field text="Total KM (calculated)" readOnly required={false} value={km ?? ""} />
            <Field text="Journey purpose" name="reason" />
            <button disabled={busy}>{busy ? "Saving…" : "Save trip"}</button>
        </form>
    );
}
