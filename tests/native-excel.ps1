# Check only copies downloaded during the offline browser tests in a fresh Excel instance.
param([switch]$SecondPass)
$ErrorActionPreference='Stop'
$excel=New-Object -ComObject Excel.Application
try {
  $excel.Visible=$false
  $excel.DisplayAlerts=$false
  $excel.EnableEvents=$false
  $excel.AskToUpdateLinks=$false
  $excel.AutomationSecurity=3
  Write-Output "Excel $($excel.Version)"
  foreach($case in @(
    @{file='reference-compact';tab='August -2026';row=43;img=6},
    @{file='reference-keyword';tab='GBP';row=48;img=7},
    @{file='keyword';tab='GBP';row=3;img=7},
    @{file='compact';tab='GBP';row=2;img=6}
  )){
    if($SecondPass){$case.file='second-'+$case.file}
    $path=(Resolve-Path -LiteralPath ("test-results\"+$case.file+'.xlsx')).Path
    $book=$excel.Workbooks.Open($path,0,$true)
    try {
      $sheet=$book.Worksheets.Item($case.tab)
      $r=$case.row
      if($book.RepairMode){throw 'Workbook in repair mode'}
      if($sheet.Cells.Item($r,2).HasFormula){throw 'Literal interpreted as a formula'}
      if($sheet.Cells.Item($r,2).Value2 -ne '=Literal & title'){throw 'Unexpected title'}
      if($sheet.Cells.Item($r,4).Formula -ne "=LEN(C$r)"){throw 'Unexpected LEN formula'}
      if($sheet.Cells.Item($r,4).Value2 -ne $sheet.Cells.Item($r,3).Value2.Length){throw 'Count differs'}
      if($sheet.Cells.Item($r,1).Value2 -ne 46023){throw 'Unexpected date'}
      if($sheet.Cells.Item($r,$case.img).Hyperlinks.Item(1).Address -ne 'https://example.org/img.png'){throw 'Image target changed'}
      if($case.img -eq 7 -and $sheet.Cells.Item($r,5).Value2 -ne 'test keyword'){throw 'Keyword missing'}
      if($case.tab -eq 'GBP' -and $book.Worksheets.Count -eq 4){
        $review=$book.Worksheets.Item(1)
        if($review.CommentsThreaded.Count -ne 3 -or $review.Range('A1').CommentThreaded.Replies.Count -ne 1){throw 'Comment threads changed'}
      }
      if($SecondPass){
        $next=$r+1
        if($sheet.Cells.Item($next,4).Formula -ne "=LEN(C$next)" -or $sheet.Cells.Item($next,2).Value2 -ne 'Second record'){throw 'Second pass failed'}
      }else{
        $copy=Join-Path $PWD ('test-results\native-'+$case.file+'.xlsx')
        $book.SaveCopyAs($copy)
      }
      Write-Output "$($case.file) $($book.Worksheets.Count) sheets, $($sheet.Name) row $r OK"
    } finally {
      $book.Close($false)
      [void][Runtime.InteropServices.Marshal]::ReleaseComObject($book)
    }
  }
}finally{
  $excel.Quit()
  [void][Runtime.InteropServices.Marshal]::ReleaseComObject($excel)
}
