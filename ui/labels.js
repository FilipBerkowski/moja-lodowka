export const categories=['Bez kategorii','Nabiał i jaja','Warzywa','Owoce','Pieczywo','Mięso i ryby','Wędliny','Gotowe dania','Napoje','Produkty suche','Inne']
export const reasons=['Nie podano','Minął termin','Zepsuło się','Za duży zakup','Resztki posiłku','Nie smakowało','Inny powód']
export function suggest(name=''){
 const words=name.toLowerCase()
 const groups=[/jogurt|ser(ek|a|\s|$)|skyr|mlek|jaj|kefir|śmietan|masło|twar[oó]g|mozzarell/,/ogór|pomidor|marchew|sałat|papryk|kapust|ziemniak|cukini|broku/,/jabł|grusz|banan|malin|borów|cytryn|truskaw|winogron|pomarańcz/,/chleb|bułk|bagiet|rogal/,/mięso|kurcz|łoso|dorsz|indyk|wołow|ryb/,/szynk|kiełbas|salami|parówk|wędlin/,/pierog|pizz|zupa|danie/,/sok|napój|woda|lemoniad/,/mąka|makaron|ryż|kasza|płatki/]
 return categories[groups.findIndex(re=>re.test(words))+1]
}
