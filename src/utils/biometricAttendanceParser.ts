/**
 * Biometric Attendance CSV & HTML Parser & Reconciliation Engine
 * Tailored for OSBIC Biometric Punch Machine exports (.csv, .txt, .xls, .html)
 * Compatible with ZKTeco, Hikvision, BioTime, Anviz, Realand
 */

export interface RawBiometricRow {
  firstName: string;
  lastName: string;
  fullName: string;
  employeeBadge: string; // e.g. "23" or "EMP-001"
  position?: string;
  department?: string;
  dateStr: string; // Raw date e.g. "24/11/2026"
  dateISO: string; // Parsed YYYY-MM-DD
  dutyTimeStr?: string; // e.g. "08:30 AM - 06:00 PM"
  punchIn?: string | null; // e.g. "9:10 AM"
  punchOut?: string | null; // e.g. "6:05 PM"
  plannedHoursStr?: string; // e.g. "9:30"
  workTimeStr?: string; // e.g. "9:21"
  lateStr?: string; // e.g. "0:40"
  lateMinutes: number; // e.g. 40
  earlyStr?: string; // e.g. "2:02"
  earlyMinutes: number; // e.g. 122
  overtimeStr?: string; // e.g. "0:00"
  overtimeHours: number;
  absentStr?: string; // e.g. "9:30"
  actualTimeStr?: string; // e.g. "9:12"
  actualHours: number;
  exceptionCount: number; // 1 if missing punch
  isMissingPunch: boolean;
  isAbsent: boolean;
  isPresent: boolean;
  device?: string;
}

export interface ReconciledAttendanceDay {
  date: string; // YYYY-MM-DD
  dutyTime?: string;
  punchIn?: string | null;
  punchOut?: string | null;
  plannedHours?: string;
  actualHoursStr?: string;
  actualHoursNum: number;
  lateMinutes: number;
  earlyMinutes: number;
  overtimeHours: number;
  isMissingPunch: boolean;
  status: 'present' | 'late' | 'absent' | 'half_day' | 'on_leave' | 'remote';
  leaveType?: string | null;
  notes?: string;
}

export interface EmployeeMonthlySummary {
  employeeBadge: string;
  matchedProfileId: string | null;
  employeeName: string;
  department: string;
  avatarUrl?: string | null;
  totalDaysInSheet: number;
  presentDays: number;
  absentDays: number;
  approvedLeaveDays: number;
  totalWorkHours: number;
  totalLateMinutes: number;
  totalEarlyMinutes: number;
  totalOvertimeHours: number;
  missingPunchesCount: number;
  netPayableDays: number;
  records: ReconciledAttendanceDay[];
}

// Convert "HH:MM", "H:MM", or "HH:MM:SS" / AM-PM to minutes from midnight (0 - 1439)
export function parseTimeToMinutes(timeStr?: string | null): number {
  if (!timeStr || !timeStr.trim()) return 0;
  const trimmed = timeStr.trim();
  const isPM = /pm/i.test(trimmed);
  const isAM = /am/i.test(trimmed);
  const clean = trimmed.replace(/[^\d:]/g, '');
  const parts = clean.split(':');
  if (parts.length >= 2) {
    let h = parseInt(parts[0], 10) || 0;
    const m = parseInt(parts[1], 10) || 0;
    if (isPM && h < 12) h += 12;
    if (isAM && h === 12) h = 0;
    return h * 60 + m;
  }
  return 0;
}

// Convert "HH:MM" or "H:MM" duration to total minutes
export function parseDurationToMinutes(val?: string | null): number {
  if (!val || val.trim() === '' || val === '0:00' || val === '00:00') return 0;
  const cleaned = val.trim();
  const parts = cleaned.split(':');
  if (parts.length === 2) {
    const h = parseInt(parts[0], 10) || 0;
    const m = parseInt(parts[1], 10) || 0;
    return h * 60 + m;
  }
  const numeric = parseFloat(cleaned);
  return isNaN(numeric) ? 0 : Math.round(numeric * 60);
}

// Convert "HH:MM" or "H:MM" to decimal hours (e.g. "9:30" -> 9.5)
export function parseDurationToHours(val?: string | null): number {
  const mins = parseDurationToMinutes(val);
  return Number((mins / 60).toFixed(2));
}

// Parse "DD/MM/YYYY", "YYYY/MM/DD", or "YYYY-MM-DD" to standard ISO "YYYY-MM-DD"
export function parseDateToISO(rawDate: string): string {
  if (!rawDate) return '';
  const trimmed = rawDate.trim();
  // Check if contains '/'
  if (trimmed.includes('/')) {
    const parts = trimmed.split('/');
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        // YYYY/MM/DD
        return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
      } else {
        // DD/MM/YYYY
        const day = parts[0].padStart(2, '0');
        const month = parts[1].padStart(2, '0');
        const year = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
        return `${year}-${month}-${day}`;
      }
    }
  }
  // Check if contains '-'
  if (trimmed.includes('-')) {
    const parts = trimmed.split('-');
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        // YYYY-MM-DD
        return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
      } else if (parts[2].length === 4) {
        // DD-MM-YYYY
        return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    }
  }
  return trimmed;
}

// Check if content is HTML-based (e.g. machine .xls or .html export)
export function isHTMLContent(content: string): boolean {
  const lower = content.slice(0, 1000).toLowerCase();
  return lower.includes('<html') || lower.includes('<table') || lower.includes('<tr');
}

// Parse HTML Table to 2D array of string cells
export function parseHTMLTableToRows(htmlText: string): string[][] {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlText, 'text/html');
    const trElements = doc.querySelectorAll('tr');
    const tableData: string[][] = [];

    trElements.forEach(tr => {
      const cells = tr.querySelectorAll('th, td');
      if (cells.length > 0) {
        const rowData: string[] = [];
        cells.forEach(cell => {
          // Normalize whitespace and non-breaking spaces
          const text = (cell.textContent || '').replace(/\u00a0/g, ' ').trim();
          rowData.push(text);
        });
        if (rowData.some(c => c !== '')) {
          tableData.push(rowData);
        }
      }
    });

    return tableData;
  } catch (err) {
    console.error('Failed to parse HTML table:', err);
    return [];
  }
}

// Parse standard CSV text respecting quoted fields
export function parseCSVToRows(csvText: string): string[][] {
  const lines: string[][] = [];
  const rawLines = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  for (const line of rawLines) {
    if (!line.trim()) continue;
    const row: string[] = [];
    let insideQuote = false;
    let entry = '';

    // Determine delimiter: comma, tab, or semicolon
    let delimiter = ',';
    if (!line.includes(',') && line.includes(';')) delimiter = ';';
    else if (!line.includes(',') && line.includes('\t')) delimiter = '\t';

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (insideQuote && line[i + 1] === '"') {
          entry += '"';
          i++; // skip escaped quote
        } else {
          insideQuote = !insideQuote;
        }
      } else if (char === delimiter && !insideQuote) {
        row.push(entry.trim());
        entry = '';
      } else {
        entry += char;
      }
    }
    row.push(entry.trim());
    lines.push(row);
  }

  return lines;
}

/**
 * Main parser: takes raw file text (CSV, TXT, or machine-exported HTML/XLS)
 * and extracts structured biometric rows
 */
export function parseBiometricCSV(fileContent: string): RawBiometricRow[] {
  // 1. Convert file content to 2D string array
  const table = isHTMLContent(fileContent)
    ? parseHTMLTableToRows(fileContent)
    : parseCSVToRows(fileContent);

  if (table.length === 0) return [];

  // 2. Find header row by detecting expected keywords
  let headerIndex = -1;
  for (let i = 0; i < Math.min(table.length, 15); i++) {
    const rowStr = table[i].join(' ').toLowerCase();
    if (
      (rowStr.includes('name') || rowStr.includes('employee') || rowStr.includes('ac-no')) &&
      (rowStr.includes('date') || rowStr.includes('time') || rowStr.includes('punch') || rowStr.includes('device'))
    ) {
      headerIndex = i;
      break;
    }
  }

  // Fallback: search for row containing 'date'
  if (headerIndex === -1) {
    headerIndex = table.findIndex(r => r.some(c => c.toLowerCase().includes('date')));
  }
  if (headerIndex === -1) headerIndex = 0;

  const headers = table[headerIndex].map(h => h.trim().toLowerCase());

  // Helper to find column index with candidate names
  const findCol = (...candidates: string[]): number => {
    for (const c of candidates) {
      const idx = headers.findIndex(h => h === c.toLowerCase() || h.includes(c.toLowerCase()));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const colName = findCol('name', 'full name', 'employee name');
  const colFirstName = findCol('first name', 'fname', 'first_name');
  const colLastName = findCol('last name', 'lname', 'last_name', 'surname');
  const colEmployee = findCol('employee no.', 'employee no', 'emp no', 'emp no.', 'ac-no', 'employee', 'badge', 'id', 'user id');
  const colDepartment = findCol('department', 'departme', 'dept');
  const colDate = findCol('date', 'punch date', 'work date');
  const colTime = findCol('time', 'punch time', 'clock time');
  const colDevice = findCol('device', 'terminal', 'location');
  const colDutyTime = findCol('duty time', 'timetable', 'shift');
  const colPunchIn = findCol('punch in', 'clock in', 'in time', 'in');
  const colPunchOut = findCol('punch out', 'clock out', 'out time', 'out');
  const colPlannedHours = findCol('duty time', 'expected hours');
  const colWorkTime = findCol('work time', 'worktime', 'worked hours');
  const colLate = findCol('late', 'late time', 'late in');
  const colEarly = findCol('early', 'early time', 'early out');
  const colOvertime = findCol('overtime', 'ot');
  const colAbsentTime = findCol('absent time', 'absent', 'absence');
  const colActualTime = findCol('actual time', 'actualtime', 'total work');
  const colException = findCol('exception', 'exceptions', 'remark', 'anomalies');

  // ─── Format Check: Raw Punch Log (e.g. Name, Emp No, Dept, Date, Time, Device) ───
  const isRawPunchLog = colTime !== -1 && colPunchIn === -1;

  if (isRawPunchLog) {
    // Collect all raw punch events
    interface PunchEvent {
      fullName: string;
      employeeBadge: string;
      department?: string;
      rawDate: string;
      dateISO: string;
      timeStr: string;
      timeMins: number;
      device?: string;
    }

    const events: PunchEvent[] = [];

    for (let i = headerIndex + 1; i < table.length; i++) {
      const row = table[i];
      if (row.length === 0 || row.every(c => !c.trim())) continue;

      const employeeBadge = colEmployee !== -1 ? (row[colEmployee] || '').trim() : '';
      let fullName = colName !== -1 ? (row[colName] || '').trim() : '';
      if (!fullName) {
        const fn = colFirstName !== -1 ? (row[colFirstName] || '').trim() : '';
        const ln = colLastName !== -1 ? (row[colLastName] || '').trim() : '';
        fullName = `${fn} ${ln}`.trim();
      }
      if (!fullName && employeeBadge) {
        fullName = `Employee #${employeeBadge}`;
      }

      const rawDate = colDate !== -1 ? (row[colDate] || '').trim() : '';
      const dateISO = parseDateToISO(rawDate);
      const timeStr = colTime !== -1 ? (row[colTime] || '').trim() : '';
      const timeMins = parseTimeToMinutes(timeStr);
      const department = colDepartment !== -1 ? (row[colDepartment] || '').trim() : undefined;
      const device = colDevice !== -1 ? (row[colDevice] || '').trim() : undefined;

      if (dateISO && (employeeBadge || fullName) && timeStr) {
        events.push({
          fullName,
          employeeBadge,
          department,
          rawDate,
          dateISO,
          timeStr,
          timeMins,
          device
        });
      }
    }

    // Group events by (employeeBadge/fullName + dateISO)
    const grouped = new Map<string, PunchEvent[]>();
    for (const ev of events) {
      const key = `${ev.employeeBadge || ev.fullName}__${ev.dateISO}`;
      if (!grouped.has(key)) {
        grouped.set(key, []);
      }
      grouped.get(key)!.push(ev);
    }

    const aggregatedRows: RawBiometricRow[] = [];

    for (const [, dayEvents] of grouped.entries()) {
      if (dayEvents.length === 0) continue;
      // Sort punches chronologically by minutes
      dayEvents.sort((a, b) => a.timeMins - b.timeMins);

      const firstEv = dayEvents[0];
      const lastEv = dayEvents[dayEvents.length - 1];

      const punchIn = firstEv.timeStr;
      const punchOut = dayEvents.length > 1 ? lastEv.timeStr : null;

      // Work duration in hours
      let actualHours = 0;
      if (punchOut && lastEv.timeMins > firstEv.timeMins) {
        actualHours = Number(((lastEv.timeMins - firstEv.timeMins) / 60).toFixed(2));
      }

      // Late calculation against standard 08:30 AM duty start (510 minutes)
      const standardDutyStart = 510; // 08:30 AM
      let lateMinutes = 0;
      if (firstEv.timeMins > standardDutyStart) {
        lateMinutes = firstEv.timeMins - standardDutyStart;
      }

      // Overtime calculation: work exceeding 9 hours
      let overtimeHours = 0;
      if (actualHours > 9) {
        overtimeHours = Number((actualHours - 9).toFixed(2));
      }

      const isMissingPunch = !punchOut || dayEvents.length === 1;

      aggregatedRows.push({
        firstName: firstEv.fullName.split(' ')[0] || '',
        lastName: firstEv.fullName.split(' ').slice(1).join(' ') || '',
        fullName: firstEv.fullName,
        employeeBadge: firstEv.employeeBadge,
        department: firstEv.department,
        dateStr: firstEv.rawDate,
        dateISO: firstEv.dateISO,
        dutyTimeStr: '08:30 AM - 06:00 PM',
        punchIn,
        punchOut,
        plannedHoursStr: '09:30',
        workTimeStr: actualHours > 0 ? `${Math.floor(actualHours)}:${Math.round((actualHours % 1) * 60).toString().padStart(2, '0')}` : undefined,
        lateStr: lateMinutes > 0 ? `${Math.floor(lateMinutes / 60)}:${(lateMinutes % 60).toString().padStart(2, '0')}` : '0:00',
        lateMinutes,
        earlyStr: '0:00',
        earlyMinutes: 0,
        overtimeStr: overtimeHours > 0 ? `${overtimeHours.toFixed(1)}h` : '0:00',
        overtimeHours,
        absentStr: '0:00',
        actualTimeStr: actualHours > 0 ? `${actualHours.toFixed(2)}h` : undefined,
        actualHours,
        exceptionCount: isMissingPunch ? 1 : 0,
        isMissingPunch,
        isAbsent: false,
        isPresent: true,
        device: firstEv.device
      });
    }

    return aggregatedRows;
  }

  // ─── Format 2: Daily Summary Sheet (Pre-calculated In, Out, Late, Work Time) ───
  const parsedRows: RawBiometricRow[] = [];

  for (let i = headerIndex + 1; i < table.length; i++) {
    const row = table[i];
    if (row.length === 0 || row.every(c => !c.trim())) continue;

    const firstName = colFirstName !== -1 ? row[colFirstName] || '' : '';
    const lastName = colLastName !== -1 ? row[colLastName] || '' : '';
    let fullName = colName !== -1 ? row[colName] || '' : `${firstName} ${lastName}`.trim();
    const employeeBadge = colEmployee !== -1 ? row[colEmployee] || '' : '';
    if (!fullName && employeeBadge) fullName = `Employee #${employeeBadge}`;

    const rawDate = colDate !== -1 ? row[colDate] || '' : '';
    const dateISO = parseDateToISO(rawDate);

    // Skip if date or employee badge is invalid
    if (!dateISO || (!employeeBadge && !fullName)) continue;

    const dutyTimeStr = colDutyTime !== -1 ? row[colDutyTime] || '' : '';
    const punchIn = colPunchIn !== -1 && row[colPunchIn] ? row[colPunchIn].trim() : null;
    const punchOut = colPunchOut !== -1 && row[colPunchOut] ? row[colPunchOut].trim() : null;

    const lateStr = colLate !== -1 ? row[colLate] || '' : '';
    const lateMinutes = parseDurationToMinutes(lateStr);

    const earlyStr = colEarly !== -1 ? row[colEarly] || '' : '';
    const earlyMinutes = parseDurationToMinutes(earlyStr);

    const overtimeStr = colOvertime !== -1 ? row[colOvertime] || '' : '';
    const overtimeHours = parseDurationToHours(overtimeStr);

    const absentStr = colAbsentTime !== -1 ? row[colAbsentTime] || '' : '';
    const absentMins = parseDurationToMinutes(absentStr);

    const actualTimeStr = colActualTime !== -1 ? row[colActualTime] || '' : (colWorkTime !== -1 ? row[colWorkTime] || '' : '');
    const actualHours = parseDurationToHours(actualTimeStr);

    const exceptionRaw = colException !== -1 ? row[colException] || '' : '';
    const exceptionCount = parseInt(exceptionRaw, 10) || 0;

    // Detect status flags
    const hasPunch = Boolean(punchIn || punchOut);
    const isMissingPunch = Boolean((punchIn && !punchOut) || (!punchIn && punchOut) || exceptionCount > 0);
    const isAbsent = !hasPunch && absentMins > 0;
    const isPresent = Boolean(punchIn && (punchOut || actualHours > 0));

    parsedRows.push({
      firstName,
      lastName,
      fullName: fullName || 'Employee',
      employeeBadge,
      department: colDepartment !== -1 ? row[colDepartment] : undefined,
      dateStr: rawDate,
      dateISO,
      dutyTimeStr,
      punchIn,
      punchOut,
      plannedHoursStr: colPlannedHours !== -1 ? row[colPlannedHours] : undefined,
      workTimeStr: colWorkTime !== -1 ? row[colWorkTime] : undefined,
      lateStr,
      lateMinutes,
      earlyStr,
      earlyMinutes,
      overtimeStr,
      overtimeHours,
      absentStr,
      actualTimeStr,
      actualHours,
      exceptionCount,
      isMissingPunch,
      isAbsent,
      isPresent,
      device: colDevice !== -1 ? row[colDevice] : undefined
    });
  }

  return parsedRows;
}

/**
 * Reconciles parsed biometric rows with system profiles & approved leave requests
 * Optionally overrides matching with a selected targetEmployeeId
 */
export function reconcileBiometricAttendance(
  rawRows: RawBiometricRow[],
  profiles: Array<{
    id: string;
    full_name: string;
    employee_code?: string | null;
    department?: string | null;
    avatar_url?: string | null;
  }>,
  approvedLeaves: Array<{
    id: string;
    employee_id: string;
    leave_type: string;
    start_date: string;
    end_date: string;
    status: string;
  }> = [],
  targetEmployeeId?: string | null
): EmployeeMonthlySummary[] {
  // If targetEmployeeId is specified, map all rows directly to this target employee
  const targetProfile = targetEmployeeId ? profiles.find(p => p.id === targetEmployeeId) : null;

  // Group rows by employeeBadge (or single target employee key)
  const groups = new Map<string, RawBiometricRow[]>();

  for (const row of rawRows) {
    const key = targetProfile
      ? targetProfile.id
      : (row.employeeBadge || row.fullName);

    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key)!.push(row);
  }

  const summaries: EmployeeMonthlySummary[] = [];

  for (const [badgeKey, rows] of groups.entries()) {
    let matched = targetProfile || null;

    if (!matched) {
      // Attempt match with profiles
      matched = profiles.find(p => {
        // 1. Match by employee_code
        if (p.employee_code) {
          const cleanEmpCode = p.employee_code.toLowerCase().replace(/[^a-z0-9]/g, '');
          const cleanBadge = badgeKey.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (cleanEmpCode === cleanBadge) return true;
          // e.g. "EMP-023" vs "23"
          const numInProfile = cleanEmpCode.replace(/\D/g, '');
          const numInBadge = cleanBadge.replace(/\D/g, '');
          if (numInProfile && numInBadge && parseInt(numInProfile, 10) === parseInt(numInBadge, 10)) {
            return true;
          }
        }
        // 2. Match by full_name
        const profileName = (p.full_name || '').toLowerCase().trim();
        const sampleRow = rows[0];
        const rowName = sampleRow.fullName.toLowerCase().trim();
        if (profileName && rowName && (profileName.includes(rowName) || rowName.includes(profileName))) {
          return true;
        }
        return false;
      }) || null;
    }

    const firstRow = rows[0];
    const employeeName = matched?.full_name || firstRow.fullName;
    const department = matched?.department || firstRow.department || 'Operations';
    const profileId = matched?.id || null;
    const displayBadge = matched?.employee_code || firstRow.employeeBadge || badgeKey;

    // Process each day
    const reconciledDays: ReconciledAttendanceDay[] = [];
    let totalWorkHours = 0;
    let totalLateMinutes = 0;
    let totalEarlyMinutes = 0;
    let totalOvertimeHours = 0;
    let presentDaysCount = 0;
    let absentDaysCount = 0;
    let approvedLeaveDaysCount = 0;
    let missingPunchesCount = 0;

    for (const r of rows) {
      // Check if this date falls within an approved leave
      let onLeaveRecord = null;
      if (profileId) {
        onLeaveRecord = approvedLeaves.find(l => {
          return (
            l.employee_id === profileId &&
            l.status === 'approved' &&
            l.start_date <= r.dateISO &&
            r.dateISO <= l.end_date
          );
        });
      }

      let status: ReconciledAttendanceDay['status'] = 'absent';
      let leaveType: string | null = null;
      let notes = '';

      if (onLeaveRecord) {
        status = 'on_leave';
        leaveType = onLeaveRecord.leave_type;
        notes = `Approved ${onLeaveRecord.leave_type} leave`;
        approvedLeaveDaysCount++;
      } else if (r.isMissingPunch) {
        status = r.lateMinutes > 0 ? 'late' : 'present';
        notes = 'Missing punch out recorded (anomalous)';
        missingPunchesCount++;
        presentDaysCount++;
      } else if (r.isPresent) {
        status = r.lateMinutes > 0 ? 'late' : 'present';
        presentDaysCount++;
      } else if (r.isAbsent) {
        status = 'absent';
        notes = 'Unexcused absence';
        absentDaysCount++;
      } else {
        // Off day / rest day
        status = 'present';
        notes = 'Rest day / Off duty';
      }

      totalWorkHours += r.actualHours;
      totalLateMinutes += r.lateMinutes;
      totalEarlyMinutes += r.earlyMinutes;
      totalOvertimeHours += r.overtimeHours;

      reconciledDays.push({
        date: r.dateISO,
        dutyTime: r.dutyTimeStr,
        punchIn: r.punchIn,
        punchOut: r.punchOut,
        plannedHours: r.plannedHoursStr,
        actualHoursStr: r.actualTimeStr,
        actualHoursNum: r.actualHours,
        lateMinutes: r.lateMinutes,
        earlyMinutes: r.earlyMinutes,
        overtimeHours: r.overtimeHours,
        isMissingPunch: r.isMissingPunch,
        status,
        leaveType,
        notes: notes || undefined
      });
    }

    // Net payable days: Total days - unexcused absences
    const totalDaysInSheet = rows.length;
    const netPayableDays = Math.max(0, totalDaysInSheet - absentDaysCount);

    summaries.push({
      employeeBadge: displayBadge,
      matchedProfileId: profileId,
      employeeName,
      department,
      avatarUrl: matched?.avatar_url || null,
      totalDaysInSheet,
      presentDays: presentDaysCount,
      absentDays: absentDaysCount,
      approvedLeaveDays: approvedLeaveDaysCount,
      totalWorkHours: Number(totalWorkHours.toFixed(1)),
      totalLateMinutes,
      totalEarlyMinutes,
      totalOvertimeHours: Number(totalOvertimeHours.toFixed(1)),
      missingPunchesCount,
      netPayableDays,
      records: reconciledDays.sort((a, b) => a.date.localeCompare(b.date))
    });
  }

  return summaries;
}
