export const icons=[
 ['🛒','Groceries'],['🥕','Produce'],['🥛','Dairy'],['🥯','Bakery'],['🍚','Rice & grains'],
 ['☕','Drinks'],['🥤','Cold drinks'],['🧂','Spices'],['🍪','Snacks'],['🧊','Frozen foods'],
 ['🧼','Personal care'],['🧹','Home care'],['🐾','Pets'],['🍎','Fruit'],['📦','Other']
];
export function defaultIcon(name){
 const defaults={Produce:'🥕','Dairy & eggs':'🥛',Pantry:'🛒',Bakery:'🥯'};
 return Object.hasOwn(defaults,name)?defaults[name]:'🛒';
}
