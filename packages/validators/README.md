# uk-business-validators

Offline validation for UK business identifiers. Zero dependencies, ESM, typed.

- **Postcodes**: validate, normalise (`"sw1a1aa"` → `"SW1A 1AA"`), split into area, district and sector, check against all 124 postcode areas, and find postcodes inside free-text addresses.
- **VAT numbers**: HMRC's mod-97 and mod-9755 check digits, branch numbers, and government (GD) and health (HA) numbers.
- **Companies House numbers**: normalise (`"4766814"` → `"04766814"`, `"sc 12345"` → `"SC012345"`) and explain the prefix (Scotland, LLP, overseas company, and so on).
- **Operator licence numbers**: GB goods (O) and PSV (P) licences.

```sh
npm install uk-business-validators
```

```ts
import { normalisePostcode, findPostcodes, validateVat, normaliseCompanyNumber, parseCompanyNumber } from "uk-business-validators";

normalisePostcode(" ls9   0ps ");                 // "LS9 0PS"
findPostcodes("Unit 3, M1 House, Leeds LS9 0PS"); // ["LS9 0PS"]  (M1 House is not a postcode)
validateVat("GB 220 4302 31");                    // { valid: true, formatted: "GB220430231", kind: "standard", scheme: "mod97" }
validateVat("GB220430232");                       // { valid: false, reason: "Check digits do not match ..." }
normaliseCompanyNumber("4766814");                // "04766814"
parseCompanyNumber("OC301234");                   // { entityType: "Limited liability partnership", jurisdiction: "England and Wales", ... }
```

## What "valid" means

These checks are about format and check digits. A valid postcode might never have been issued, and a VAT number with correct check digits might not be registered. To confirm either online, use [`uk-business-mcp`](https://www.npmjs.com/package/uk-business-mcp), which looks postcodes up on postcodes.io and checks VAT numbers with HMRC.

Why normalise company numbers? Other registers, including the operator licence register, drop leading zeros and add spaces. If you join datasets on raw company numbers, they silently fail to match.

## Licence

MIT
