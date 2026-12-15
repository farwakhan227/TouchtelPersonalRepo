export const googleBusinessSummary = { name: "TouchTel – Fix Your Phone", rating: 4.8, reviewCount: 382, reviewUrl: "https://share.google/7Crco3XuLWKSV9Rx9" } as const;

export type GoogleReview = {
  name: string;
  rating: number;
  review: string;
  relativeDate: string;
};

/**
 * Unique, complete five-star reviews transcribed from the supplied Google
 * screenshots dated 2026-09-29. Relative dates are as shown in those screenshots.
 * Preserve customer wording; do not duplicate records for carousel looping.
 */
export const googleReviews: GoogleReview[] = [
  {
    name: "Thanujan Jeyathilaka",
    rating: 5,
    relativeDate: "4 weeks ago",
    review: "Great service! I brought my laptop in for repair, and they had it fixed and working perfectly within just a couple of hours. The staff was super friendly and efficient. Highly recommend!",
  },
  {
    name: "Armaan Sandha",
    rating: 5,
    relativeDate: "3 months ago",
    review: "I purchased 14 pro max they have Given me best deal thanks a lot must recommend see you back again",
  },
  {
    name: "Shajicaa Sivakumaran",
    rating: 5,
    relativeDate: "5 months ago",
    review: "Great experience at this shop. The staff were very friendly and welcoming. They were able to fix my phone display in 20 minutes. The price was very reasonable and the customer service was excellent. I’d definitely recommend this repair shop.",
  },
  {
    name: "Kirk Berry",
    rating: 5,
    relativeDate: "3 months ago",
    review: "This was by far the best experience, customer service and most definitely the greatest outcome.  My phone needed some repairs and I it was repaired to being almost brand new!  I will always come back and recommend TouchTel Fix Ur Phone to everyone!!!\n\n@COURTVISIONathletics",
  },
  {
    name: "Ramanpreet Kaur",
    rating: 5,
    relativeDate: "4 months ago",
    review: "Staff there is very professional. Jafar is very nice and assisted us in buying our electronics. He was patient, helpful, and made the whole experience easy. Highly recommended!",
  },
  {
    name: "Sarah Mahmud",
    rating: 5,
    relativeDate: "5 months ago",
    review: "BEST PLACE EVER. I needed charge for my laptop and they helped me no questions asked. Jafar is an amazing person. Thank you!! I recommend for everyone to come to this store if they need any tech repairs.",
  },
  {
    name: "Sritharan Selliah",
    rating: 5,
    relativeDate: "5 months ago",
    review: "Must recommend best customer service. The guy jaff was so excellent he had done best interaction with me I buy samsung  z Fold 5 he had given me all accessories free thank you and I will back soon with all my friends. And also thanks to Arif",
  },
  {
    name: "Shine with Laxee",
    rating: 5,
    relativeDate: "3 months ago",
    review: "Amazing service, the staff was very kind and knowledgeable. Able to change my cracked cellphone screen, battery and gave me a screen protector, all under reasonable rate.",
  },
  {
    name: "Parman Mangat",
    rating: 5,
    relativeDate: "5 months ago",
    review: "I had my broken iPhone screen fixed at a reasonable price quickly. The service was great and the staff were very helpful. Highly recommend!",
  },
  {
    name: "G Manhas",
    rating: 5,
    relativeDate: "5 months ago",
    review: "They did an excellent job fixing my touch screen laptop, twice. Very quick and efficient service, same day completion. Also very kind people.",
  },
  {
    name: "Nerosh S",
    rating: 5,
    relativeDate: "3 weeks ago",
    review: "Great honest service and prices are really good. Stop by for all your phone needs.",
  },
  {
    name: "Fatai Al-Ameen",
    rating: 5,
    relativeDate: "4 weeks ago",
    review: "JAFF GIVEN ME 17 pro max in 15 bills that’s was very best deal best store in Scarborough\nThank you see you again",
  },
  {
    name: "Tajvir Dhatt",
    rating: 5,
    relativeDate: "6 months ago",
    review: "Great customer service and fast work with amazing pricing. Definitely a go to spot for my needs and will recommend",
  },
  {
    name: "MK Hopkins",
    rating: 5,
    relativeDate: "10 months ago",
    review: "Jaff and a few of his team were super helpful fixing my completely smashed iPhone 12 haha. Both the front and back were smashed but within no time they had everything working like brand new the same day! Amazing prices, amazing staff and it seems no issue is too much for them to handle! 100% recommend.",
  },
  {
    name: "Bruce Girdler",
    rating: 5,
    relativeDate: "a month ago",
    review: "Fast, friendly service. Doesn't attempt to up sell. Quality work, Will return when needed.",
  },
];
