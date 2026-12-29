import { RetrievalMethod } from '@research-intelligence/shared';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CreateEvaluationCaseDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  question!: string;

  @IsIn([
    'factual',
    'multi_doc',
    'methods_results',
    'tables',
    'similar_terminology',
    'ambiguous',
    'unanswerable',
  ])
  questionType!: string;

  @IsOptional()
  @IsString()
  expectedAnswer?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  relevantDocumentIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  relevantChunkIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  expectedCitations?: string[];

  @IsBoolean()
  shouldAbstain!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewerNotes?: string;
}

export class CreateEvaluationDatasetDto {
  @IsString()
  @MinLength(1)
  knowledgeBaseId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  version!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateEvaluationCaseDto)
  cases!: CreateEvaluationCaseDto[];
}

export class StartEvaluationRunDto {
  @IsString()
  @MinLength(1)
  datasetId!: string;

  @IsEnum(RetrievalMethod)
  retrievalMethod!: RetrievalMethod;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  topK?: number = 6;

  @IsOptional()
  @IsBoolean()
  runModelEvaluators?: boolean = false;
}
