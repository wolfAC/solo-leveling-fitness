import { HttpsError } from "firebase-functions/v2/https";
import { Validator, type Schema } from "jsonschema";

const validator = new Validator();

/** Checks a callable payload against its JSON schema; throws `invalid-argument`. */
export function validate<T>(data: unknown, schema: Schema): T {
  const result = validator.validate(data, schema);
  if (!result.valid) {
    throw new HttpsError("invalid-argument", result.errors.map((e) => e.stack).join("; "));
  }
  return data as T;
}
