import { NextRequest, NextResponse } from 'next/server';

// Exact headers extracted from "LookupDost File template.xlsx"
const HEADERS: Record<string, string[]> = {
  hitachi: [
    'Warranty Serial No.','Customer Premium','Retailer Premium','Zopper Plan Duration',
    'Warranty Activation Code','Warranty Purchase Date','Month','Year','Warranty Start Date',
    'Warranty End Date','Warranty Verified','Brand Warranty Duration','Warranty Status',
    'Warranty Type','Store ID','Store Name','parent_channel','Distributor ID','Distributor Name',
    'Store Type','Business ID','Business Name','Customer_City','Customer_State','Customer_Name',
    'Customer_Mobile','Customer_Email','Customer_Address','Customer_PinCode','Appliance Model Name',
    'Invoice_Number','Product_Category_ID','Product_Category','Product_Coverage',
    'Product_Serial_Number','Product Purchased Date','los_number','sla_number','display_plan_name',
    'Warranty_Mode','Payment_Status','payment_mode','source','Insured_Company','Insured_Status',
    'Retailer Invoice No.','CRM ID','Remarks','Additional Remarks',
  ],
  godrej: [
    'Warranty Serial No.','Customer Premium','Retailer Premium','Zopper Plan Duration',
    'Warranty Activation Code','Warranty Purchase Date','Warranty Start Date','Warranty End Date',
    'Warranty Verified','Brand Warranty Duration','Warranty Status','Warranty Type','Store ID',
    'Store Name','parent_channel','Distributor ID','Distributor Name','Store Type','Business ID',
    'Business Name','Customer_City','Customer_State','Customer_Name','Customer_Mobile',
    'Customer_Email','Customer_Address','Appliance Model Name','Invoice_Number',
    'Product_Category_ID','Product_Category','Product_Coverage','Product_Serial_Number',
    'Product Purchased Date','los_number','sla_number','display_plan_name','Warranty_Mode',
    'Payment_Status','payment_mode','source','Insured_Company','Insured_Status',
    'Retailer Invoice No.','Contract ID','Remarks','Additional Remarks',
  ],
  samsung: [
    'Warranty Serial No.','Customer Premium','Retailer Premium','Zopper Plan Duration',
    'Warranty Activation Code','Warranty Purchase Date','Warranty Start Date','Warranty End Date',
    'Brand Warranty Duration','Warranty Status','Warranty Type','Store_ID','Store_Name',
    'Branch_Name','Parent_ID','Parent_Name','Business Name','Appliance Model Name',
    'Product_Category','Product_Serial_Number','Product Purchased Date','display_plan_name',
    'Samsung Policy ID','PID',
  ],
  incentive: [
    'Transaction ID','Transaction Date','Month','Executive User ID','Executive Name',
    'Beneficiary Name','Bank Account Number','IFSC Code','Wallet ID','Txn Amount',
    'Closing Amount','Nature of Txn','Warranty ID','Serial Number','Channel',
    'Business Name','Customer State','Distributor Name','SO Name','Credit Source',
    'PAN Number','PAN Status','Remarks','Final Status','Bank UTR',
  ],
};

function toCSVRow(headers: string[]): string {
  return headers
    .map((h) => (h.includes(',') || h.includes('"') ? `"${h.replace(/"/g, '""')}"` : h))
    .join(',');
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ brand: string }> },
) {
  const { brand } = await params;

  if (brand === 'delete') {
    return new NextResponse('﻿Plan ID,Brand\n', {
      headers: {
        'Content-Type': 'text/csv;charset=utf-8',
        'Content-Disposition': 'attachment; filename="delete_template.csv"',
      },
    });
  }

  const headers = HEADERS[brand];
  if (!headers) return new NextResponse('Not found', { status: 404 });

  const csv = '﻿' + toCSVRow(headers) + '\n';

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv;charset=utf-8',
      'Content-Disposition': `attachment; filename="${brand}_import_template.csv"`,
    },
  });
}
