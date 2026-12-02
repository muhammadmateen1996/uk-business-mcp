# UK goods vehicle operators for hire: register snapshot 2026-12-02

Built from the Traffic Commissioners' operator licence register (Open Government Licence v3.0) with [uk-business-mcp](https://github.com/muhammadmateen1996/uk-business-mcp). All numbers are counts of licences. A business with licences in several traffic areas is counted once per licence.

## Headline figures

- **63,988** valid goods vehicle operator licences in Great Britain.
- **33,341** of them are *standard* licences, which allow carrying other people's goods for hire. Hauliers and couriers need this type.
- **76.2%** of standard licences authorise between 1 and 10 vehicles, which makes them small firms.
- The median standard licence authorises **4** vehicles. In total, standard licences authorise **453,551** vehicles.

## Fleet size (standard licences)

| Vehicles authorised | Licences | Share |
| --- | ---: | ---: |
| 1 vehicle | 4,155 | 12.5% |
| 2-5 vehicles | 15,061 | 45.2% |
| 6-10 vehicles | 6,199 | 18.6% |
| 11-25 vehicles | 4,482 | 13.4% |
| 26-50 vehicles | 1,973 | 5.9% |
| 51-100 vehicles | 916 | 2.7% |
| 101+ vehicles | 554 | 1.7% |
| 0 (no vehicles authorised) | 1 | 0% |

## By region (standard licences, where the operating centre is)

| Region or nation | Licences | Share |
| --- | ---: | ---: |
| South East | 4,171 | 12.5% |
| West Midlands | 4,098 | 12.3% |
| East of England | 4,038 | 12.1% |
| East Midlands | 3,505 | 10.5% |
| North West | 3,422 | 10.3% |
| Yorkshire and The Humber | 3,398 | 10.2% |
| South West | 2,801 | 8.4% |
| Scotland | 2,718 | 8.2% |
| Wales | 1,945 | 5.8% |
| London | 1,423 | 4.3% |
| North East | 1,020 | 3.1% |
| Postcode not found (terminated or mistyped) | 802 | 2.4% |

## By traffic area (standard licences)

Traffic areas are the Traffic Commissioners' licensing areas, named as the DVSA files name them. Their borders differ from the regions above. For example, the "North East of England" area also covers Yorkshire and The Humber, and the "East of England" area also covers much of the East Midlands.

| Traffic area | Licences | Share |
| --- | ---: | ---: |
| East of England | 6,935 | 20.8% |
| North East of England | 5,137 | 15.4% |
| West of England | 4,578 | 13.7% |
| North West of England | 4,265 | 12.8% |
| West Midlands | 4,176 | 12.5% |
| London and the South East of England | 3,479 | 10.4% |
| Scotland | 2,779 | 8.3% |
| Wales | 1,992 | 6% |

## Top postcode areas (standard licences, correspondence address)

| Postcode area | Licences | Share |
| --- | ---: | ---: |
| B (Birmingham) | 1,052 | 3.2% |
| DN (Doncaster) | 887 | 2.7% |
| PE (Peterborough) | 823 | 2.5% |
| LE (Leicester) | 811 | 2.4% |
| S (Sheffield) | 782 | 2.3% |
| DE (Derby) | 708 | 2.1% |
| IP (Ipswich) | 648 | 1.9% |
| CV (Coventry) | 615 | 1.8% |
| NG (Nottingham) | 610 | 1.8% |
| NN (Northampton) | 605 | 1.8% |
| RM (Romford) | 556 | 1.7% |
| BS (Bristol) | 496 | 1.5% |
| WV (Wolverhampton) | 490 | 1.5% |
| CM (Chelmsford) | 465 | 1.4% |
| M (Manchester) | 458 | 1.4% |
| ST (Stoke-on-Trent) | 449 | 1.3% |
| SA (Swansea) | 446 | 1.3% |
| SY (Shrewsbury) | 442 | 1.3% |
| WA (Warrington) | 420 | 1.3% |
| ME (Rochester) | 417 | 1.3% |

## Licence types (all valid goods licences)

| Licence type | Licences | Share |
| --- | ---: | ---: |
| Restricted | 30,647 | 47.9% |
| Standard National | 23,567 | 36.8% |
| Standard International | 9,774 | 15.3% |

## Method and caveats

- Only licences with a current status (valid or curtailed) are counted. Suspended licences are left out.
- The DVSA export repeats a licence once per transport manager, director or partner, with the same vehicle count and operating centre. Rows were merged by licence number, so each licence is counted once.
- The export gives one operating centre address per licence. Regions use that postcode, or the correspondence postcode when there is none. Postcode areas use the correspondence address, which is sometimes an accountant's or head office.
- The register covers goods vehicles over 3.5 tonnes, and vans used for hire abroad. A courier that only runs vans under 3.5 tonnes inside Great Britain needs no licence and is not in this data. The smallest same-day courier firms are under-counted for this reason.
- "Vehicles authorised" is the maximum a licence allows. It is not the number of vehicles actually running.
- Northern Ireland licenses operators separately and is not included.
- Names of transport managers, directors and partners were never read. Sole traders appear under their trading names as published, and are flagged with is_company=false.

## Source files

The Traffic Commissioners' register CSVs as published by DVSA on data.gov.uk (updated weekly), downloaded on 2026-12-02:

- OLBSLicenceReport_East of England.csv: 13,165 licences from 33,345 rows
- OLBSLicenceReport_London and the South East of England.csv: 7,915 licences from 19,962 rows
- OLBSLicenceReport_North East of England.csv: 10,285 licences from 27,034 rows
- OLBSLicenceReport_North West of England.csv: 9,393 licences from 25,102 rows
- OLBSLicenceReport_Scotland.csv: 5,639 licences from 15,756 rows
- OLBSLicenceReport_Wales.csv: 4,721 licences from 11,639 rows
- OLBSLicenceReport_West Midlands.csv: 8,102 licences from 20,671 rows
- OLBSLicenceReport_West of England.csv: 9,818 licences from 26,411 rows

Regions: postcodes.io, which uses ONS and Ordnance Survey open data (Open Government Licence).

Data: operators.csv (one row per licence). Summary figures: summary.json.
