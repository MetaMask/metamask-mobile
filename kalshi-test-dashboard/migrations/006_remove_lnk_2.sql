delete from journeys where id = 'UKYC-LNK-2';

update journeys
set display_order = 4
where id = 'UKYC-LNK-3';

update journeys
set prompt_template = 'Run kalshi-kyc-linking-visual-testing on iOS light mode and report plain-English results for UKYC-LNK-7, UKYC-LNK-5, UKYC-LNK-1, and UKYC-LNK-3.'
where skill = 'kalshi-kyc-linking-visual-testing';
