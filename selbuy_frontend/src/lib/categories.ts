/**
 * The ONE category list for the whole store.
 * Used by the store menu, search filters and the seller "Add product" form.
 * Keep in sync with selbuy_backend/validators/categories.js (the backend rejects other names).
 */
export const CATEGORY_TREE = [
  { name: "Mobile Phones", icon: "phone", subs: ["Mobile Phones", "Tablets", "Mobile Accessories", "Smart Watches"] },
  { name: "Vehicles", icon: "car", subs: ["Cars", "Spare Parts", "Car Accessories"] },
  { name: "Property For Sale", icon: "home", subs: ["Houses", "Apartments", "Plots", "Commercial"] },
  { name: "Property For Rent", icon: "home", subs: ["Houses for Rent", "Flats for Rent", "Rooms", "Offices"] },
  { name: "Electronics & Home Appliances", icon: "cpu", subs: ["TV", "Cameras", "Headphones", "Kitchen Appliances"] },
  { name: "Bikes", icon: "car", subs: ["Motorcycles", "Scooters", "Bicycles", "Bike Parts"] },
  { name: "Business, Industrial & Agriculture", icon: "bag", subs: ["Business for Sale", "Industrial Machinery", "Agriculture"] },
  { name: "Services", icon: "package", subs: ["Home Services", "Tuition", "Events", "Travel"] },
  { name: "Jobs", icon: "book", subs: ["Full Time", "Part Time", "Online", "Internships"] },
  { name: "Animals", icon: "package", subs: ["Pets", "Livestock", "Pet Accessories"] },
  { name: "Furniture & Home Decor", icon: "home", subs: ["Sofa", "Beds", "Tables", "Decor"] },
  { name: "Fashion & Beauty", icon: "shirt", subs: ["Men", "Women", "Kids", "Cosmetics"] },
  { name: "Books, Sports & Hobbies", icon: "book", subs: ["Books", "Sports", "Musical Instruments", "Collectibles"] },
  { name: "Kids", icon: "game", subs: ["Toys", "Kids Fashion", "Prams", "School"] },
  { name: "Laptops & PCs", icon: "laptop", subs: ["Laptops", "Desktops", "Accessories", "Monitors"] },
  { name: "Cameras", icon: "camera", subs: ["DSLR", "Mirrorless", "Lenses", "Action Cameras"] },
];

export const CATEGORY_NAMES: string[] = CATEGORY_TREE.map((c) => c.name);
