import React, { useState } from 'react';
import { AccountsNavHeader } from '../../../components/employee/accounts/AccountsNavHeader';
import { PaymentLedgerBoard } from '../../../components/employee/accounts/PaymentLedgerBoard';

export default function GeneralJournalPL() {
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);

  return (
    <div className="space-y-6 pb-16">
      <AccountsNavHeader
        title="Journal & Payment Ledger"
        description="Daily Debit, Credit, Contra internal transfers, Opening Balance, and live Running Balance (OMR) — synced with HR Portal (read-only)."
        selectedBranchId={selectedBranchId}
        onBranchChange={setSelectedBranchId}
      />

      <PaymentLedgerBoard
        readOnly={false}
        branchId={selectedBranchId}
        onBranchChange={setSelectedBranchId}
        title="OSBIC International — Payment Ledger"
      />
    </div>
  );
}
