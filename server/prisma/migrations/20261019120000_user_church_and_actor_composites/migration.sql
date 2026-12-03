-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT "User_approvedById_fkey";

-- DropForeignKey
ALTER TABLE "UserRole" DROP CONSTRAINT "UserRole_userId_fkey";

-- DropForeignKey
ALTER TABLE "UserRole" DROP CONSTRAINT "UserRole_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "Member" DROP CONSTRAINT "Member_addedById_fkey";

-- DropForeignKey
ALTER TABLE "DepartmentMember" DROP CONSTRAINT "DepartmentMember_churchId_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "DepartmentMember" DROP CONSTRAINT "DepartmentMember_churchId_memberId_fkey";

-- DropForeignKey
ALTER TABLE "Service" DROP CONSTRAINT "Service_createdById_fkey";

-- DropForeignKey
ALTER TABLE "AttendanceRecord" DROP CONSTRAINT "AttendanceRecord_churchId_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "AttendanceRecord" DROP CONSTRAINT "AttendanceRecord_churchId_memberId_fkey";

-- DropForeignKey
ALTER TABLE "AttendanceRecord" DROP CONSTRAINT "AttendanceRecord_markedById_fkey";

-- DropForeignKey
ALTER TABLE "AttendanceSummary" DROP CONSTRAINT "AttendanceSummary_churchId_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "AttendanceSummary" DROP CONSTRAINT "AttendanceSummary_compiledById_fkey";

-- DropForeignKey
ALTER TABLE "Offering" DROP CONSTRAINT "Offering_churchId_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "Offering" DROP CONSTRAINT "Offering_recordedById_fkey";

-- DropForeignKey
ALTER TABLE "Offering" DROP CONSTRAINT "Offering_finalizedById_fkey";

-- DropForeignKey
ALTER TABLE "Offering" DROP CONSTRAINT "Offering_approvedById_fkey";

-- DropForeignKey
ALTER TABLE "OfferingCategory" DROP CONSTRAINT "OfferingCategory_churchId_offeringId_fkey";

-- DropForeignKey
ALTER TABLE "DenominationCount" DROP CONSTRAINT "DenominationCount_churchId_categoryId_fkey";

-- DropForeignKey
ALTER TABLE "OfferingRevision" DROP CONSTRAINT "OfferingRevision_churchId_offeringId_fkey";

-- DropForeignKey
ALTER TABLE "OfferingRevision" DROP CONSTRAINT "OfferingRevision_recordedById_fkey";

-- DropForeignKey
ALTER TABLE "IncomeCategory" DROP CONSTRAINT "IncomeCategory_updatedById_fkey";

-- DropForeignKey
ALTER TABLE "WeeklyFinancialReport" DROP CONSTRAINT "WeeklyFinancialReport_preparedById_fkey";

-- DropForeignKey
ALTER TABLE "WeeklyFinancialReport" DROP CONSTRAINT "WeeklyFinancialReport_approvedById_fkey";

-- DropForeignKey
ALTER TABLE "WeeklyExpense" DROP CONSTRAINT "WeeklyExpense_preparedById_fkey";

-- DropForeignKey
ALTER TABLE "WeeklyExpense" DROP CONSTRAINT "WeeklyExpense_approvedById_fkey";

-- DropForeignKey
ALTER TABLE "ExpenseItem" DROP CONSTRAINT "ExpenseItem_churchId_expenseId_fkey";

-- DropForeignKey
ALTER TABLE "ApprovalComment" DROP CONSTRAINT "ApprovalComment_authorId_fkey";

-- DropForeignKey
ALTER TABLE "ApprovalComment" DROP CONSTRAINT "ApprovalComment_churchId_financialReportId_fkey";

-- DropForeignKey
ALTER TABLE "ApprovalComment" DROP CONSTRAINT "ApprovalComment_churchId_weeklyExpenseId_fkey";

-- DropForeignKey
ALTER TABLE "ApprovalComment" DROP CONSTRAINT "ApprovalComment_churchId_offeringId_fkey";

-- DropForeignKey
ALTER TABLE "ApprovalComment" DROP CONSTRAINT "ApprovalComment_churchId_departmentReportId_fkey";

-- DropForeignKey
ALTER TABLE "DepartmentReport" DROP CONSTRAINT "DepartmentReport_churchId_departmentId_fkey";

-- DropForeignKey
ALTER TABLE "DepartmentReport" DROP CONSTRAINT "DepartmentReport_submittedById_fkey";

-- DropForeignKey
ALTER TABLE "DepartmentReport" DROP CONSTRAINT "DepartmentReport_reviewedById_fkey";

-- DropForeignKey
ALTER TABLE "MemberImport" DROP CONSTRAINT "MemberImport_uploadedById_fkey";

-- DropForeignKey
ALTER TABLE "MemberImportRow" DROP CONSTRAINT "MemberImportRow_churchId_importId_fkey";

-- DropForeignKey
ALTER TABLE "MemberImportRow" DROP CONSTRAINT "MemberImportRow_duplicateOfMemberId_fkey";

-- DropForeignKey
ALTER TABLE "MemberImportRow" DROP CONSTRAINT "MemberImportRow_resolvedMemberId_fkey";

-- DropForeignKey
ALTER TABLE "MemberImportRow" DROP CONSTRAINT "MemberImportRow_resolvedById_fkey";

-- DropForeignKey
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_userId_fkey";

-- DropForeignKey
ALTER TABLE "AuditEvent" DROP CONSTRAINT "AuditEvent_actorId_fkey";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "fullName",
ADD COLUMN     "churchId" TEXT NOT NULL,
ADD COLUMN     "memberId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "UserRole" ADD COLUMN     "churchId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "ApprovalComment" ALTER COLUMN "authorId" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "User_memberId_key" ON "User"("memberId");

-- CreateIndex
CREATE INDEX "User_churchId_idx" ON "User"("churchId");

-- CreateIndex
CREATE UNIQUE INDEX "User_churchId_id_key" ON "User"("churchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "User_churchId_memberId_key" ON "User"("churchId", "memberId");

-- CreateIndex
CREATE INDEX "UserRole_churchId_idx" ON "UserRole"("churchId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "Church"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_churchId_memberId_fkey" FOREIGN KEY ("churchId", "memberId") REFERENCES "Member"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_churchId_approvedById_fkey" FOREIGN KEY ("churchId", "approvedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_churchId_fkey" FOREIGN KEY ("churchId") REFERENCES "Church"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_churchId_userId_fkey" FOREIGN KEY ("churchId", "userId") REFERENCES "User"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_churchId_departmentId_fkey" FOREIGN KEY ("churchId", "departmentId") REFERENCES "Department"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Member" ADD CONSTRAINT "Member_churchId_addedById_fkey" FOREIGN KEY ("churchId", "addedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "DepartmentMember" ADD CONSTRAINT "DepartmentMember_churchId_departmentId_fkey" FOREIGN KEY ("churchId", "departmentId") REFERENCES "Department"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "DepartmentMember" ADD CONSTRAINT "DepartmentMember_churchId_memberId_fkey" FOREIGN KEY ("churchId", "memberId") REFERENCES "Member"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_churchId_createdById_fkey" FOREIGN KEY ("churchId", "createdById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_churchId_serviceId_fkey" FOREIGN KEY ("churchId", "serviceId") REFERENCES "Service"("churchId", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_churchId_memberId_fkey" FOREIGN KEY ("churchId", "memberId") REFERENCES "Member"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_churchId_markedById_fkey" FOREIGN KEY ("churchId", "markedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AttendanceSummary" ADD CONSTRAINT "AttendanceSummary_churchId_serviceId_fkey" FOREIGN KEY ("churchId", "serviceId") REFERENCES "Service"("churchId", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AttendanceSummary" ADD CONSTRAINT "AttendanceSummary_churchId_compiledById_fkey" FOREIGN KEY ("churchId", "compiledById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Offering" ADD CONSTRAINT "Offering_churchId_serviceId_fkey" FOREIGN KEY ("churchId", "serviceId") REFERENCES "Service"("churchId", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Offering" ADD CONSTRAINT "Offering_churchId_recordedById_fkey" FOREIGN KEY ("churchId", "recordedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Offering" ADD CONSTRAINT "Offering_churchId_finalizedById_fkey" FOREIGN KEY ("churchId", "finalizedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Offering" ADD CONSTRAINT "Offering_churchId_approvedById_fkey" FOREIGN KEY ("churchId", "approvedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "OfferingCategory" ADD CONSTRAINT "OfferingCategory_churchId_offeringId_fkey" FOREIGN KEY ("churchId", "offeringId") REFERENCES "Offering"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "DenominationCount" ADD CONSTRAINT "DenominationCount_churchId_categoryId_fkey" FOREIGN KEY ("churchId", "categoryId") REFERENCES "OfferingCategory"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "OfferingRevision" ADD CONSTRAINT "OfferingRevision_churchId_offeringId_fkey" FOREIGN KEY ("churchId", "offeringId") REFERENCES "Offering"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "OfferingRevision" ADD CONSTRAINT "OfferingRevision_churchId_recordedById_fkey" FOREIGN KEY ("churchId", "recordedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "IncomeCategory" ADD CONSTRAINT "IncomeCategory_churchId_updatedById_fkey" FOREIGN KEY ("churchId", "updatedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "WeeklyFinancialReport" ADD CONSTRAINT "WeeklyFinancialReport_churchId_preparedById_fkey" FOREIGN KEY ("churchId", "preparedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "WeeklyFinancialReport" ADD CONSTRAINT "WeeklyFinancialReport_churchId_approvedById_fkey" FOREIGN KEY ("churchId", "approvedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "WeeklyExpense" ADD CONSTRAINT "WeeklyExpense_churchId_preparedById_fkey" FOREIGN KEY ("churchId", "preparedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "WeeklyExpense" ADD CONSTRAINT "WeeklyExpense_churchId_approvedById_fkey" FOREIGN KEY ("churchId", "approvedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ExpenseItem" ADD CONSTRAINT "ExpenseItem_churchId_expenseId_fkey" FOREIGN KEY ("churchId", "expenseId") REFERENCES "WeeklyExpense"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ApprovalComment" ADD CONSTRAINT "ApprovalComment_churchId_authorId_fkey" FOREIGN KEY ("churchId", "authorId") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ApprovalComment" ADD CONSTRAINT "ApprovalComment_churchId_financialReportId_fkey" FOREIGN KEY ("churchId", "financialReportId") REFERENCES "WeeklyFinancialReport"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ApprovalComment" ADD CONSTRAINT "ApprovalComment_churchId_weeklyExpenseId_fkey" FOREIGN KEY ("churchId", "weeklyExpenseId") REFERENCES "WeeklyExpense"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ApprovalComment" ADD CONSTRAINT "ApprovalComment_churchId_offeringId_fkey" FOREIGN KEY ("churchId", "offeringId") REFERENCES "Offering"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "ApprovalComment" ADD CONSTRAINT "ApprovalComment_churchId_departmentReportId_fkey" FOREIGN KEY ("churchId", "departmentReportId") REFERENCES "DepartmentReport"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "DepartmentReport" ADD CONSTRAINT "DepartmentReport_churchId_departmentId_fkey" FOREIGN KEY ("churchId", "departmentId") REFERENCES "Department"("churchId", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "DepartmentReport" ADD CONSTRAINT "DepartmentReport_churchId_submittedById_fkey" FOREIGN KEY ("churchId", "submittedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "DepartmentReport" ADD CONSTRAINT "DepartmentReport_churchId_reviewedById_fkey" FOREIGN KEY ("churchId", "reviewedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "MemberImport" ADD CONSTRAINT "MemberImport_churchId_uploadedById_fkey" FOREIGN KEY ("churchId", "uploadedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "MemberImportRow" ADD CONSTRAINT "MemberImportRow_churchId_importId_fkey" FOREIGN KEY ("churchId", "importId") REFERENCES "MemberImport"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "MemberImportRow" ADD CONSTRAINT "MemberImportRow_churchId_duplicateOfMemberId_fkey" FOREIGN KEY ("churchId", "duplicateOfMemberId") REFERENCES "Member"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "MemberImportRow" ADD CONSTRAINT "MemberImportRow_churchId_resolvedMemberId_fkey" FOREIGN KEY ("churchId", "resolvedMemberId") REFERENCES "Member"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "MemberImportRow" ADD CONSTRAINT "MemberImportRow_churchId_resolvedById_fkey" FOREIGN KEY ("churchId", "resolvedById") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_churchId_userId_fkey" FOREIGN KEY ("churchId", "userId") REFERENCES "User"("churchId", "id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_churchId_actorId_fkey" FOREIGN KEY ("churchId", "actorId") REFERENCES "User"("churchId", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

