\# DEVELOPMENT SPECIFICATION

\## Jordan Scholarships Points Calculator

\### Academic Year 2026–2027



Document Type: Software Development Specification

Project Version: 1.0

Interface Language: Arabic

Interface Direction: RTL

Project Type: Educational Points Calculator



\---



\# 1. PROJECT PURPOSE



The project is an Arabic web application designed to calculate estimated points for students interested in Jordanian internal scholarships and student loans for the academic year 2026–2027.



The main purpose is to allow students to:



\- Enter their academic and personal information.

\- Select their educational institution.

\- Calculate their estimated points.

\- Understand how each scoring category contributes to their total.

\- View the calculation details transparently.



The application is an informational and educational tool.



It is not an official government system.



\## 1.1 Core Project Principle



THE APPLICATION IS A POINTS CALCULATOR ONLY.



The application must calculate points according to the approved scoring rules.



It must not act as an automated scholarship eligibility system or simulate scholarship and loan allocation.



\---



\# 2. PROJECT SCOPE



\## 2.1 Included Functions



The application must support:



1\. Academic achievement points calculation.

2\. Sibling points calculation.

3\. National Aid and Complementary Support points calculation.

4\. Geographic points calculation.

5\. Additional humanitarian points calculation.

6\. Automatic educational institution identification.

7\. Automatic grading system identification.

8\. Detailed results and calculation explanations.

9\. Displaying eligibility conditions in an expandable section.

10\. Administrative management of the website and its data.

11\. Website usage analytics.



\## 2.2 Excluded Functions



The application must NOT:



\- Automatically determine whether a student is eligible to apply.

\- Prevent a student from using the calculator because of eligibility conditions.

\- Reject a student based on eligibility conditions.

\- Calculate scholarship quotas.

\- Calculate the number of available seats.

\- Simulate scholarship or loan distribution.

\- Rank applicants against one another.

\- Predict acceptance or rejection.

\- Guarantee scholarship or loan nomination.



\---



\# 3. DATABASE STRUCTURE



The application must use the master data stored in:



Jordan Scholarships - Master Data



The database is divided into three main sections.



\## 3.1 GeographicData



Contains:



\- Regions.csv

\- Governorates.csv

\- Districts.csv

\- GeographicExceptions.csv

\- GeographicRelationships.csv



Purpose:



To identify the student's Tawjihi school district and compare its geographical location with the educational institution.



\## 3.2 EducationalInstitutions



Contains:



\- Institutions.csv

\- Campuses.csv

\- GradingSystems.csv

\- InstitutionGradingSystems.csv



Purpose:



To identify institutions, campuses, locations and grading systems.



\## 3.3 ScholarshipRules



Contains:



\- EligibilityConditions.csv

\- ScoringCategories.csv

\- AcademicScoringRules.csv

\- SiblingScoringRules.csv

\- FinancialSupportRules.csv

\- GeographicScoringRules.csv

\- HumanitarianCases.csv



Purpose:



To provide the scoring rules and the eligibility conditions displayed to students.



\## 3.4 Data Source Principle



The CSV files are the master data source.



The application must not independently invent or hardcode alternative institutional, geographical or scoring information.



The application must read the data and maintain the relationships using the unique IDs defined in the files.



If a required record or relationship is missing, the application must report the issue rather than silently inventing a value.



\---



\# 4. STUDENT WORKFLOW



The student workflow must be simple and clear.



The following sequence defines the intended calculator interaction.



\## Step 1: Tawjihi Certificate Type



Ask the student:



"ما نوع شهادة الثانوية العامة لديك؟"



Options:



\- أردنية

\- غير أردنية



If the student selects Jordanian:



\- Display the Tawjihi school district selection.

\- Use the selected district for geographic scoring.



If the student selects non-Jordanian:



\- Automatically assign the honorary geographic district defined in GeographicExceptions.csv.

\- Do not ask the student to select a Jordanian Tawjihi district.



The honorary district must not be treated as an ordinary geographical district.



Its geographic scoring treatment must follow an explicitly approved rule. Do not automatically assign 100 points without an approved rule.



\## Step 2: Educational Institution Type



Ask the student to select:



\- جامعة حكومية

\- كلية حكومية



Then display the relevant institutions from Institutions.csv.



Only active institutions included in the approved master data should appear.



The institution list must contain the approved 31 institutions.



\## Step 3: Educational Institution and Campus



The student selects the educational institution.



If the institution has multiple campuses or branches, the application must display the relevant campus selection.



The campus determines the geographical location used for geographic scoring.



The grading system must be determined automatically from InstitutionGradingSystems.csv.



The student must not manually choose the grading system.



If the institution has a specific campus-level grading rule, that rule takes priority over the institution-level default.



\## Step 4: Student Academic Status



Ask whether the student is:



\- مستجد

\- غير مستجد



\### New Student



For a new student, use the Tawjihi average.



The scoring formula depends on the educational category:



\- University student.

\- College student.



\### Non-New University Student



Ask the student to select:



\- طب بشري أو طب أسنان

\- تخصص آخر



If the student selects Medicine or Dentistry:



\- Request the annual academic average.



If the student selects Another Specialty:



\- Request the cumulative academic average.



\### Non-New College Student



Request the cumulative academic average.



Do not ask college students to select the Medicine or Dentistry category.



\## Step 5: Academic Average



The application must display the appropriate average input based on:



\- Student academic status.

\- Educational institution.

\- Campus.

\- Automatically identified grading system.

\- Relevant academic scoring rule.



Supported grading systems:



1\. GPA out of 4.

2\. GPA out of 4.2.

3\. Percentage out of 100.



For the 4.2 system:



Convert the entered average to a 4-point scale using:



Converted GPA = (Entered GPA / 4.2) × 4



Then calculate academic points using the applicable GPA formula.



The application must validate that the entered value is within the grading system's defined range.



\## Step 6: Siblings



Ask:



"هل لديك إخوة يدرسون على مقاعد الدراسة؟"



Options:



\- نعم

\- لا



If the answer is No:



\- Sibling points = 0.



If the answer is Yes:



\- Ask for the number of siblings currently enrolled in educational institutions.



Each eligible sibling contributes 100 points.



Maximum counted siblings: 2.



Maximum sibling points: 200.



The sibling rule includes siblings enrolled in universities or colleges, whether inside or outside Jordan, according to the approved rule.



\## Step 7: National Aid and Complementary Support



Ask:



"هل تستفيد من المعونة الوطنية أو الدعم التكميلي؟"



Options:



\- نعم

\- لا



If Yes:



\- Award 400 points.



If No:



\- Award 0 points.



The maximum for this scoring category is 400 points.



National Aid and Complementary Support must not be added together to produce 800 points.



\## Step 8: Humanitarian Cases



Ask whether the student has one of the approved humanitarian cases.



If Yes, display the four approved cases:



1\. تغيير مكان الإقامة لظروف خارجة عن الإرادة.

2\. وفاة كلا الوالدين.

3\. طلاق الطالبة أو وفاة زوجها.

4\. قصور طويل الأمد لرب الأسرة.



The student may receive 100 additional estimated points for one approved humanitarian case.



Maximum humanitarian points: 100.



The application must clearly explain that humanitarian cases require official verification and approval by the competent committee.



The calculator's estimated addition does not constitute official approval.



\## Step 9: Calculate Results



After completing the required inputs, calculate and display the student's estimated points.



The result must show:



\- Academic points.

\- Sibling points.

\- Financial support points.

\- Geographic points.

\- Basic points total.

\- Additional humanitarian points, if applicable.

\- Final theoretical total.



\---



\# 5. ACADEMIC SCORING



The academic category has a maximum of 300 points.



The application must support four scoring paths.



\## 5.1 University New Students



Source: Tawjihi Average.



Formula:



Academic Points = 48 + 7.2 × (Average - 65)



Minimum input: 65

Maximum input: 100

Maximum points: 300



Reference values:



| Average | Points |

|---:|---:|

| 65 | 48 |

| 70 | 84 |

| 75 | 120 |

| 80 | 156 |

| 85 | 192 |

| 90 | 228 |

| 95 | 264 |

| 100 | 300 |



\## 5.2 College New Students



Source: Tawjihi Average.



Formula:



Academic Points = 48 + 5.04 × (Average - 50)



Minimum input: 50

Maximum input: 100

Maximum points: 300



Reference values:



| Average | Points |

|---:|---:|

| 50 | 48 |

| 60 | 98.4 |

| 70 | 148.8 |

| 80 | 199.2 |

| 90 | 249.6 |

| 100 | 300 |



\## 5.3 Percentage-Based University and College Students



Source:



\- Previous semester or annual average, depending on the student's academic category.



Formula:



Academic Points = 48 + 6.3 × (Average - 60)



Minimum input: 60

Maximum input: 100

Maximum points: 300



Reference values:



| Average | Points |

|---:|---:|

| 60 | 48 |

| 68 | 98.4 |

| 76 | 148.8 |

| 84 | 199.2 |

| 92 | 249.6 |

| 100 | 300 |



\## 5.4 GPA-Based University and College Students



Source:



\- Previous semester or annual average, depending on the student's academic category.



Formula:



Academic Points = 48 + 126 × (GPA - 2)



Minimum input: 2

Maximum input: 4

Maximum points: 300



Reference values:



| GPA | Points |

|---:|---:|

| 2.0 | 48 |

| 2.4 | 98.4 |

| 2.8 | 148.8 |

| 3.2 | 199.2 |

| 3.6 | 249.6 |

| 4.0 | 300 |



\## 5.5 Academic Rule Selection



The application must select the appropriate formula automatically using:



\- Institution type.

\- Student academic status.

\- Academic average source.

\- Institution grading system.



The formulas must be read from AcademicScoringRules.csv.



The GPA-based and percentage-based non-new student rules must support both university and college students.



Do not restrict these two paths to university students only.



\---



\# 6. SIBLING SCORING



Maximum points: 200.



Points per sibling: 100.



Maximum counted siblings: 2.



Formula:



Sibling Points = MIN(Number of Eligible Siblings, 2) × 100



The student must only enter the number of currently enrolled siblings.



Do not award points for siblings who are not currently enrolled.



\---



\# 7. FINANCIAL SUPPORT SCORING



Scoring category:



National Aid and Complementary Support.



Maximum points: 400.



If the student confirms receiving either approved type of support:



400 points.



Otherwise:



0 points.



The category must never exceed 400 points.



\---



\# 8. GEOGRAPHIC SCORING



Maximum points: 100.



The geographic calculation compares:



1\. Tawjihi school district.

2\. Educational institution campus district.



The application must identify the governorate and region of each district through the geographic master data.



Approved scoring:



| Geographic Relationship | Points |

|---|---:|

| Same District | 25 |

| Different District, Same Governorate | 50 |

| Different Governorate, Same Region | 75 |

| Different Region | 100 |



The student's reference location is the Tawjihi school district, not the student's residence district.



The institution reference location is the selected campus district.



The application must not ask the student to enter the governorate or region separately.



These values must be derived from the geographic master data.



\## 8.1 Foreign Tawjihi Certificates



Foreign Tawjihi certificates are assigned the honorary district automatically.



The honorary district is not an ordinary Jordanian district.



The exact geographic scoring treatment for this special case must follow an explicitly approved rule.



Do not assume that it automatically receives 100 points.



If no approved scoring rule exists, do not silently calculate a geographic score.



\---



\# 9. HUMANITARIAN POINTS



Humanitarian points are additional points.



Maximum additional points: 100.



Approved cases:



1\. Forced change of residence due to circumstances beyond the student's control.

2\. Death of both parents.

3\. Divorce of the female student or death of her husband.

4\. Long-term disability of the head of the family, documented by the relevant official identification card.



Only one humanitarian case is counted.



The calculator may display an estimated 100-point addition.



It must clearly state that official verification and approval are required.



Humanitarian points must remain separate from the basic 1000-point total.



\---



\# 10. TOTAL POINTS CALCULATION



The basic scoring total is:



Academic Points

\+ Sibling Points

\+ Financial Support Points

\+ Geographic Points



Maximum basic total: 1000.



Humanitarian points are additional.



Final theoretical total:



Basic Total + Humanitarian Additional Points



Maximum theoretical total: 1100.



The results page must display the basic total and humanitarian addition separately.



Do not describe the 1100-point total as the basic scoring total.



\---



\# 11. RESULTS PAGE



The results page must provide a transparent breakdown.



Required information:



\## 11.1 Main Result



Display:



\- Basic Points Total / 1000.

\- Humanitarian Additional Points, if applicable.

\- Final Theoretical Total / 1100, if applicable.



\## 11.2 Scoring Breakdown



Display each category separately:



| Category | Student Points | Maximum Points |

|---|---:|---:|

| Academic Achievement | Calculated | 300 |

| Siblings | Calculated | 200 |

| Financial Support | Calculated | 400 |

| Geographic Location | Calculated | 100 |

| Basic Total | Calculated | 1000 |

| Humanitarian Additional Points | Calculated | 100 |



\## 11.3 Calculation Details



Include an expandable section titled:



"تفاصيل حساب النقاط"



It must explain:



\- The academic formula used.

\- The average entered by the student.

\- The grading system.

\- Any GPA conversion performed.

\- The number of siblings counted.

\- Financial support points.

\- The geographic comparison and awarded points.

\- Humanitarian points, if applicable.



The student must be able to understand how the final result was calculated.



\---



\# 12. ELIGIBILITY CONDITIONS DISPLAY



The eligibility conditions must appear below the calculator.



Section title:



"شروط أهلية الطالب للتقديم للقروض والمنح"



The section must be expandable and collapsible.



When the student clicks the title:



\- Display the eligibility conditions.

\- Allow the student to read them.

\- Allow the student to collapse the section again.



These conditions are informational only.



IMPORTANT:



The application must not:



\- Ask eligibility verification questions.

\- Calculate eligibility.

\- Reject the student.

\- Block calculator usage.

\- Modify scoring results based on eligibility conditions.



EligibilityConditions.csv is a display-content source only.



\---



\# 13. EDUCATIONAL INSTITUTIONS



The application must use the approved institutional master data.



Total approved institutions: 31.



The approved list consists of:



\- 10 public universities.

\- 17 Al-Balqa Applied University colleges.

\- 2 intermediate technical colleges.

\- Royal Jordanian Geographic Centre College.

\- Prince Hussein Bin Abdullah II Academy of Civil Protection.



The institutional records and IDs must be maintained in Institutions.csv.



Campus records and IDs must be maintained in Campuses.csv.



The application must not invent new institutions or campus locations.



\## 13.1 Grading Systems



Supported systems:



\- GPA out of 4.

\- GPA out of 4.2.

\- Percentage out of 100.



The application must use InstitutionGradingSystems.csv to determine the appropriate grading system.



The grading system must be selected automatically.



Special institutional facts:



\- The German Jordanian University uses the percentage system.

\- The Faculty of Architectural Engineering and Built Environment in Jabal Amman belongs to the German Jordanian University, not the University of Jordan.

\- This faculty uses the percentage system.

\- The intermediate technical college at Al al-Bayt University uses GPA out of 4.

\- The intermediate technical college at Tafila Technical University uses the percentage system.

\- Royal Jordanian Geographic Centre College uses the percentage system.

\- Prince Hussein Bin Abdullah II Academy uses GPA out of 4.



The campus and institution relationships must be consistent across all files.



\---



\# 14. ADMIN DASHBOARD



The application must provide a protected administrative dashboard.



The dashboard must support:



\## 14.1 Institution Management



\- Add institutions.

\- Edit institution information.

\- Activate or deactivate institutions.

\- Manage campuses.

\- Update campus locations.

\- Manage grading system mappings.



\## 14.2 Geographic Management



\- Manage regions.

\- Manage governorates.

\- Manage districts.

\- Update geographic relationships.

\- Manage geographic exceptions.



\## 14.3 Scoring Rules Management



\- Edit academic scoring formulas.

\- Edit sibling scoring rules.

\- Edit financial support scoring rules.

\- Edit geographic scoring rules.

\- Manage humanitarian cases.

\- Edit displayed eligibility conditions.



The application must not introduce scholarship seat allocation or quota management features.



\## 14.4 Website Content Management



Administrators must be able to edit:



\- Page titles.

\- Descriptions.

\- Instructions.

\- Announcements.

\- FAQ.

\- Legal notices.

\- Social media links.

\- Website colors and branding settings.



\## 14.5 Activity Log



The application must record administrative changes.



Required information:



\- Administrator identity.

\- Operation type.

\- Modified record.

\- Previous value.

\- New value.

\- Date and time.



\---



\# 15. ANALYTICS



The application must provide website usage analytics.



Required metrics:



\- Total visitors.

\- Unique visitors.

\- Total visits.

\- Page views.

\- Calculator starts.

\- Completed calculations.

\- Abandoned calculations.

\- Completion rate.

\- Abandonment rate.

\- Device categories.

\- Traffic sources.



Reports must support:



\- Daily statistics.

\- Weekly statistics.

\- Monthly statistics.



The system should distinguish between a visitor who only opens the website and a visitor who starts and completes the calculator.



Avoid collecting unnecessary personal information.



\---



\# 16. SOCIAL MEDIA LINKS



The website must support links to the committee's official communication channels.



Required configurable links:



\- Committee Instagram account.

\- Committee Facebook page.

\- Committee Facebook groups.



Links must be editable from the administrative dashboard.



Do not hardcode social media URLs into the application interface.



\---



\# 17. SECURITY AND PRIVACY



The application must provide:



\- Protected administrator authentication.

\- Role-based permissions.

\- Secure password storage.

\- Restricted access to administrative functions.

\- Input validation.

\- Protection against common web vulnerabilities.

\- Appropriate handling of analytics data.

\- Backup and recovery capabilities.



The application must not collect unnecessary student personal information.



The calculator should only request information required for point calculation.



\---



\# 18. BACKUP AND DATA MANAGEMENT



The system must support:



\- Manual backups.

\- Automatic backups.

\- Database export.

\- Data restoration.

\- Importing updated master data.

\- Validation of imported files.



Before importing updated CSV data, the system must validate:



\- Column names.

\- Required fields.

\- Unique identifiers.

\- Foreign-key relationships.

\- Valid grading system references.

\- Valid institution and campus references.



Invalid records must be reported instead of silently accepted.



\---



\# 19. VALIDATION AND ERROR HANDLING



The application must validate all student inputs.



Examples:



\- Academic averages must fall within the selected grading scale.

\- GPA 4.2 values must not exceed 4.2.

\- Percentage values must not exceed 100.

\- Sibling counts must be valid non-negative integers.

\- Institution selections must refer to active records.

\- Campus selections must belong to the selected institution.

\- Geographic IDs must exist in the master data.



The application must display clear Arabic error messages.



Do not calculate results using missing or invalid data.



Do not silently replace missing data with guessed values.



\---



\# 20. TESTING REQUIREMENTS



Before deployment, test the following:



\## 20.1 Academic Scoring



Verify all four academic formulas against the reference values in this document.



Test:



\- Minimum average.

\- Maximum average.

\- Intermediate reference values.

\- GPA 4 conversion.

\- GPA 4.2 conversion.

\- Percentage grading.



\## 20.2 Sibling Scoring



Test:



\- No siblings.

\- One sibling.

\- Two siblings.

\- More than two siblings.



Maximum result must remain 200.



\## 20.3 Financial Support



Test:



\- No support: 0 points.

\- Approved support: 400 points.



The result must never exceed 400.



\## 20.4 Geographic Scoring



Test:



\- Same district.

\- Different district in the same governorate.

\- Different governorate in the same region.

\- Different region.

\- Foreign certificate honorary district handling.



Do not mark the foreign certificate case as passed until its scoring treatment is formally defined.



\## 20.5 Humanitarian Points



Test:



\- No humanitarian case.

\- One humanitarian case.

\- Multiple selected humanitarian cases.



The additional points must never exceed 100.



\## 20.6 Total Calculation



Verify:



\- Maximum basic total = 1000.

\- Maximum humanitarian addition = 100.

\- Maximum theoretical total = 1100.



\## 20.7 Eligibility Conditions



Verify that:



\- The section appears below the calculator.

\- It is collapsed initially.

\- Clicking the title displays the conditions.

\- Eligibility conditions never affect calculator access.

\- Eligibility conditions never change the calculated points.



\---



\# 21. ARABIC USER INTERFACE



The entire student-facing interface must be in Arabic.



Requirements:



\- Right-to-left layout.

\- Arabic labels.

\- Clear Arabic instructions.

\- Responsive design.

\- Mobile compatibility.

\- Readable typography.

\- Consistent terminology.

\- Clear error messages.

\- Accessible interactive elements.



English technical identifiers may be used internally.



Do not display unnecessary English technical labels to students.



\---



\# 22. OFFICIAL DISCLAIMER



The website must clearly display the following notice:



"هذه الحاسبة أداة تقديرية وتوعوية مستقلة، ولا تتبع وزارة التعليم العالي والبحث العلمي أو مديرية البعثات. النتائج المعروضة تقديرية ولا تمثل قراراً رسمياً، ولا تضمن ترشيح الطالب أو حصوله على منحة أو قرض. يتحمل الطالب مسؤولية التأكد من شروط وتعليمات التقديم الرسمية."



The disclaimer must be configurable through the administrative dashboard.



\---



\# 23. DEVELOPMENT PRINCIPLES



The developer must follow these principles:



1\. Follow the approved project scope.

2\. Do not add scholarship allocation features.

3\. Do not implement automated eligibility checking.

4\. Do not invent missing institutional information.

5\. Do not invent missing geographic relationships.

6\. Use master CSV data as the source of truth.

7\. Keep scoring formulas configurable.

8\. Keep grading system mappings configurable.

9\. Separate basic points from humanitarian additional points.

10\. Validate all calculations.

11\. Preserve data consistency across files.

12\. Provide transparent calculation explanations.

13\. Keep the interface entirely Arabic for students.

14\. Do not silently assume a rule where the source data is incomplete.



\---



\# 24. UNRESOLVED ITEMS — DO NOT GUESS



The following details require explicit confirmation or an approved data source before implementation.



They must not be invented by the developer.



1\. Geographic scoring treatment for non-Jordanian Tawjihi certificates.

2\. Any missing or uncertain campus-to-district relationships.

3\. Any academic scoring path not explicitly represented in the approved AcademicScoringRules.csv.

4\. Any special academic grading exception not represented in InstitutionGradingSystems.csv.

5\. Any additional validation rule that is not part of the approved project requirements.



If one of these details is unresolved:



\- Identify the missing information.

\- Report it clearly.

\- Do not substitute a guessed value.

\- Keep the affected calculation from producing a misleading result.



\---



\# 25. FINAL PROJECT DEFINITION



The final product is an Arabic web-based estimated points calculator for Jordanian internal scholarships and loans for academic year 2026–2027.



Its main function is to calculate and explain student points.



The four basic scoring categories are:



\- Academic Achievement.

\- Siblings.

\- National Aid and Complementary Support.

\- Geographic Location.



Humanitarian points are additional.



Eligibility conditions are displayed for informational purposes only.



The application does not determine eligibility, distribute scholarships or loans, calculate quotas, rank applicants, or predict acceptance.



All calculations must follow the approved master data and scoring rules.

## Zero-Code Administration – الإدارة الكاملة دون برمجة



يجب أن يحتوي الموقع على لوحة إدارة متكاملة تسمح لمدير الموقع وفريقه بإدارة جميع أجزاء الموقع دون الحاجة إلى تعديل الأكواد أو ملفات المشروع أو الاستعانة بمطوّر.



يجب أن تتيح لوحة الإدارة:



1\. إدارة اسم الموقع وشعار لجنة كلية الهندسة وهويتها البصرية.

2\. التحكم بالألوان والخطوط والأحجام والتصميم والتنسيقات.

3\. إضافة الصفحات والأقسام وتعديلها وحذفها وترتيبها.

4\. إدارة النصوص والمحتوى والإعلانات والتنبيهات.

5\. إضافة الروابط وتعديلها وحذفها وتحديد أماكن ظهورها.

6\. إدارة الجامعات والكليات والفروع والمناطق والألوية.

7\. إدارة أسئلة الحاسبة والحقول وشروط ظهورها.

8\. إدارة معادلات وقواعد احتساب النقاط.

9\. التحكم بالعلامة المائية وشعار اللجنة في الموقع والنتائج والصور.

10\. إدارة إعدادات التحليلات والإحصائيات.

11\. حفظ التعديلات ومعاينتها قبل نشرها.

12\. الاحتفاظ بسجل للتعديلات وإمكانية الرجوع إلى نسخة سابقة.

13\. إدارة صلاحيات المستخدمين المسؤولين عن لوحة الإدارة.



يجب حفظ البيانات والإعدادات في قاعدة بيانات فعلية، وليس الاعتماد على ملفات CSV وحدها.



يجب أن تكون جميع العمليات الإدارية السابقة متاحة من خلال واجهة رسومية سهلة الاستخدام، دون الحاجة إلى كتابة أكواد برمجية.



هذا شرط أساسي في المشروع وليس ميزة اختيارية.



\---



END OF DEVELOPMENT SPECIFICATION


