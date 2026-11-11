/** Shared vocabularies. Generated people are fictional: names are random first/last pairings. */
export const FIRST_MALE = ['Aditya','Akash','Amit','Anand','Anil','Arnav','Ashok','Deepak','Dev','Dhruv','Farhan','Ganesh','Girish','Harish','Hemant','Ishaan','Jayesh','Karan','Karthik','Kiran','Krishna','Madhav','Manish','Mohan','Mukesh','Naveen','Nikhil','Nitin','Omkar','Pavan','Pranav','Rahul','Rajesh','Rakesh','Ravi','Rohit','Sachin','Sahil','Sameer','Santosh','Shankar','Siddharth','Srinivas','Sumit','Sunil','Suresh','Tarun','Tejas','Varun','Venkat','Vijay','Vinay','Vishal','Yash','Zubair']
export const FIRST_FEMALE = ['Aditi','Aishwarya','Ananya','Anjali','Anusha','Aparna','Bhavana','Chitra','Deepa','Divya','Durga','Fatima','Gauri','Geetha','Harini','Isha','Jaya','Jyothi','Kalpana','Keerthi','Lavanya','Madhuri','Mamta','Manasa','Nandini','Neeta','Nisha','Padma','Pallavi','Pooja','Radhika','Rani','Rashmi','Rekha','Revathi','Ritu','Sahana','Sandhya','Sangeeta','Sarita','Seema','Shreya','Shruti','Sneha','Swati','Tanvi','Uma','Vaishali','Varsha','Vidya','Yamini','Zoya']
export const LAST_NAMES = ['Acharya','Agarwal','Ahuja','Bansal','Bhat','Chandra','Chauhan','Chopra','Das','Desai','Deshpande','Dubey','Gandhi','Goud','Gupta','Hegde','Iyengar','Jain','Joshi','Kapoor','Kamath','Khan','Kulkarni','Kumar','Malhotra','Menon','Mishra','Mukherjee','Naidu','Nair','Pandey','Patel','Patil','Pillai','Prasad','Rao','Reddy','Roy','Saxena','Sen','Shah','Sharma','Shetty','Singh','Sinha','Srinivasan','Subramaniam','Tiwari','Varma','Verma','Yadav']

export const CITIES = [
  { city: 'Hyderabad', localities: ['Banjara Hills', 'Jubilee Hills', 'Madhapur', 'Gachibowli', 'Kukatpally', 'Somajiguda', 'Secunderabad', 'Kompally'], council: 'Telangana State Medical Council', prefix: 'TSMC/FMR', weight: 34 },
  { city: 'Bengaluru', localities: ['Indiranagar', 'Koramangala', 'Whitefield', 'Jayanagar', 'HSR Layout'], council: 'Karnataka Medical Council', prefix: 'KMC', weight: 16 },
  { city: 'Mumbai', localities: ['Andheri West', 'Bandra', 'Powai', 'Dadar', 'Chembur'], council: 'Maharashtra Medical Council', prefix: 'MMC', weight: 12 },
  { city: 'Chennai', localities: ['Adyar', 'Anna Nagar', 'T. Nagar', 'Velachery'], council: 'Tamil Nadu Medical Council', prefix: 'TNMC', weight: 11 },
  { city: 'Pune', localities: ['Kothrud', 'Baner', 'Viman Nagar'], council: 'Maharashtra Medical Council', prefix: 'MMC', weight: 7 },
  { city: 'Vijayawada', localities: ['Benz Circle', 'Labbipet', 'Patamata'], council: 'Andhra Pradesh Medical Council', prefix: 'APMC/FMR', weight: 6 },
  { city: 'New Delhi', localities: ['Saket', 'Dwarka', 'Rohini', 'Karol Bagh'], council: 'Delhi Medical Council', prefix: 'DMC/R', weight: 8 },
  { city: 'Kochi', localities: ['Kakkanad', 'Edappally', 'Vyttila'], council: 'Travancore-Cochin Medical Council', prefix: 'TCMC', weight: 6 },
] as const

export const SPECIALTIES = [
  { name: 'General Physician', qual: 'MBBS, MD (General Medicine)', fee: 500 },
  { name: 'Cardiologist', qual: 'MBBS, MD (Medicine), DM (Cardiology)', fee: 800 },
  { name: 'Dermatologist', qual: 'MBBS, MD (Dermatology)', fee: 650 },
  { name: 'Paediatrician', qual: 'MBBS, DNB (Paediatrics)', fee: 600 },
  { name: 'Orthopaedic Surgeon', qual: 'MBBS, MS (Orthopaedics)', fee: 700 },
  { name: 'Gynaecologist', qual: 'MBBS, MS (Obstetrics & Gynaecology)', fee: 750 },
  { name: 'Neurologist', qual: 'MBBS, MD, DM (Neurology)', fee: 1000 },
  { name: 'ENT Specialist', qual: 'MBBS, MS (ENT)', fee: 550 },
  { name: 'Ophthalmologist', qual: 'MBBS, MS (Ophthalmology)', fee: 600 },
  { name: 'Psychiatrist', qual: 'MBBS, MD (Psychiatry)', fee: 900 },
  { name: 'Dentist', qual: 'BDS, MDS (Prosthodontics)', fee: 450 },
  { name: 'Diabetologist', qual: 'MBBS, MD, DM (Endocrinology)', fee: 750 },
] as const

export const HOSPITALS = ['Apollo Hospitals','KIMS Hospitals','Yashoda Hospitals','Rainbow Children’s Hospital','Care Hospitals','Fernandez Hospital','AIG Hospitals','Medicover Hospitals','Sunrise Multispeciality Clinic','Lotus Family Clinic','Arogya Care Centre']
export const LANGUAGES = ['English','Hindi','Telugu','Tamil','Kannada','Malayalam','Marathi','Bengali']
export const BLOOD = ['O+','A+','B+','AB+','O−','A−','B−','AB−']
export const CONDITIONS = ['Essential hypertension','Type 2 diabetes mellitus','Hypothyroidism','Dyslipidaemia','Bronchial asthma','Migraine','PCOS','Osteoarthritis — knee','GERD','Iron-deficiency anaemia','Allergic rhinitis','Atopic dermatitis']
export const ALLERGIES = ['Penicillin','Sulfa drugs','Dust mite','Aspirin','Iodinated contrast','Peanuts','Ibuprofen','Latex']
export const BANKS = [['HDFC Bank','HDFC0001204'],['ICICI Bank','ICIC0000457'],['State Bank of India','SBIN0020154'],['Axis Bank','UTIB0001032'],['Kotak Mahindra Bank','KKBK0007461'],['Federal Bank','FDRL0001187']] as const
export const PAY_METHODS = ['UPI · okhdfcbank','UPI · ybl','UPI · paytm','HDFC Credit Card •••• 4821','ICICI Debit Card •••• 7733','SBI Credit Card •••• 2096','Net banking · Axis','UPI · okicici']
export const VISIT_REASONS = ['HbA1c review and dose adjustment','Blood pressure not controlled on current medication','Fever and body ache for three days','Persistent cough','Skin rash on forearms','Knee pain on climbing stairs','Annual health review','Thyroid report discussion','Migraine with aura','Medication side-effect query','Acne follow-up','Irregular cycles','Lower back pain','Chest discomfort on exertion','Child with recurrent cold','Follow-up after lab report','Sleep difficulty and low mood','Ear pain and reduced hearing','Blurred vision on screens','Toothache, upper left molar']
export const REVIEWERS = ['Nithya Raman','Farah Siddiqui','Vivek Bhargava','Lakshmi Prabhu']
export const SUPPORT_AGENTS = ['Nithya Raman','Tarun Khanna','Asha Fernandes','Imtiaz Ali','Pooja Bhatt']
