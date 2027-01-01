import {z} from 'zod';
const text=z.string().trim().min(1).max(300), km=z.number().nonnegative().multipleOf(0.1).max(1e8);
export const tripFields=z.object({travel_date:z.string().date(),vehicle_id:z.string().uuid(),employee_id:z.string().uuid(),senior_id:z.preprocess(value=>value===""?null:value,z.string().uuid().nullable().optional()),
 starting_location:text,destination_id:z.string().uuid(),destination_details:z.string().trim().max(300).nullish(),reason:text,starting_km:km,ending_km:km});
// z.object drops unknown keys, so client total_km / entered_by never reach the database
export const trip=tripFields.refine(t=>t.ending_km>=t.starting_km,{message:'Ending KM is below starting KM',path:['ending_km']});
