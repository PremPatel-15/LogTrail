import {expect,test} from 'vitest';
import {trip} from '../src/schema.js';
const id='00000000-0000-4000-8000-000000000000';
const ok={travel_date:'2026-12-28',vehicle_id:id,employee_id:id,destination_id:id,starting_location:'Office',reason:'Visit',starting_km:12450,ending_km:12485};
test('strips client total',()=>expect(trip.parse({...ok,total_km:999})).not.toHaveProperty('total_km'));
test('rejects reversed odometer',()=>expect(trip.safeParse({...ok,ending_km:1}).success).toBe(false));
